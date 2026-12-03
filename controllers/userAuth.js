const crypto = require("crypto");
const bcrypt = require("bcrypt");
const jwt = require("jsonwebtoken");
const validator = require("validator");
const User = require("../models/user");
const Submission = require("../models/submission.model");
const redisClient = require("../config/redis");
const { sendOtpEmail } = require("../utils/email.service");
const {
  validateSignUpData,
  validateLoginData,
  validateOtpData,
  isValidObjectId,
} = require("../utils/validator");

const isProduction = process.env.NODE_ENV === "production";
const OTP_TTL_SECONDS = 10 * 60;
const OTP_COOLDOWN_SECONDS = 60;
const MAX_OTP_ATTEMPTS = 5;

const normalizeEmail = (rawEmail) =>
  typeof rawEmail === "string" ? rawEmail.trim().toLowerCase() : "";

const getOtpKey = (emailId) => `signup_otp:${emailId}`;
const getOtpCooldownKey = (emailId) => `signup_otp_cooldown:${emailId}`;

const generateOtpCode = () => crypto.randomInt(100000, 1000000).toString();

const hashOtp = (emailId, otp) =>
  crypto
    .createHmac("sha256", process.env.JWT_SECRET || "algomentor-otp-secret")
    .update(`${emailId}:${otp}`)
    .digest("hex");

const verifyOtpHash = (emailId, otp, storedHash) => {
  if (typeof storedHash !== "string") return false;
  const expected = Buffer.from(hashOtp(emailId, otp), "hex");
  const actual = Buffer.from(storedHash, "hex");
  if (expected.length !== actual.length) return false;
  return crypto.timingSafeEqual(expected, actual);
};

// Production Cross-Origin Cookie Options:
// - httpOnly: true prevents malicious scripts from accessing the session token (XSS defense)
// - secure: true ensures cookies are only transmitted over encrypted HTTPS in production
// - sameSite: 'none' permits cross-site cookie transmission between frontend (e.g. Vercel) and backend (e.g. Render); 'lax' for localhost
const getCookieOptions = (extra = {}) => ({
  httpOnly: true,
  secure: isProduction,
  sameSite: isProduction ? "none" : "lax",
  ...extra,
});

const formatUserResponse = (user) => ({
  id: user._id,
  firstName: user.firstName,
  lastName: user.lastName,
  emailId: user.emailId,
  role: user.role,
});

const issueAuthCookie = (res, user) => {
  const token = jwt.sign(
    { _id: user._id, emailId: user.emailId, role: user.role },
    process.env.JWT_SECRET,
    { expiresIn: "1h" }
  );

  res.cookie(
    "token",
    token,
    getCookieOptions({
      maxAge: 60 * 60 * 1000, // 1 hour
    })
  );
};

// Register / Signup Controller (Step 1: validate input, stage pending user in Redis, send OTP)
const register = async (req, res) => {
  try {
    const { firstName, lastName, password } = req.body;
    const emailId = normalizeEmail(req.body.emailId || req.body.email);

    // 1. Validate request data
    validateSignUpData({ firstName, lastName, emailId, password });

    if (!redisClient.isReady) {
      return res.status(503).json({
        message: "Verification service is temporarily unavailable. Please try again shortly.",
      });
    }

    // 2. Check if user already exists
    const existingUser = await User.findOne({ emailId });
    if (existingUser) {
      return res.status(400).json({ message: "User with this email already exists" });
    }

    // 3. Enforce per-email send cooldown
    const cooldownKey = getOtpCooldownKey(emailId);
    const hasCooldown = await redisClient.get(cooldownKey);
    if (hasCooldown) {
      const ttl = await redisClient.ttl(cooldownKey);
      const waitSeconds = ttl > 0 ? ttl : OTP_COOLDOWN_SECONDS;
      return res.status(429).json({
        message: `Please wait ${waitSeconds}s before requesting another verification code.`,
        retryAfter: waitSeconds,
      });
    }

    // 4. Hash password & OTP, stage pending registration in Redis
    const passwordHash = await bcrypt.hash(password, 10);
    const otp = generateOtpCode();
    const otpKey = getOtpKey(emailId);

    const pendingPayload = {
      firstName: firstName.trim(),
      lastName: typeof lastName === "string" ? lastName.trim() : undefined,
      emailId,
      passwordHash,
      otpHash: hashOtp(emailId, otp),
      attempts: 0,
    };

    await redisClient.set(otpKey, JSON.stringify(pendingPayload), { EX: OTP_TTL_SECONDS });
    await redisClient.set(cooldownKey, "1", { EX: OTP_COOLDOWN_SECONDS });

    // 5. Send verification code via email
    try {
      await sendOtpEmail({ to: emailId, firstName: pendingPayload.firstName, otp });
    } catch (emailErr) {
      await Promise.allSettled([redisClient.del(otpKey), redisClient.del(cooldownKey)]);
      console.error("Failed to send signup OTP email:", emailErr.message);
      return res.status(502).json({
        message: "Failed to send verification email. Please try again shortly.",
      });
    }

    return res.status(200).json({
      message: `Verification code sent to ${emailId}`,
      emailId,
      requiresVerification: true,
    });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
};

// Verify Signup OTP Controller (Step 2: verify OTP, create user, issue auth cookie)
const verifyOtp = async (req, res) => {
  try {
    const emailId = normalizeEmail(req.body.emailId || req.body.email);
    const otp = typeof req.body.otp === "string" ? req.body.otp.trim() : "";

    validateOtpData({ emailId, otp });

    if (!redisClient.isReady) {
      return res.status(503).json({
        message: "Verification service is temporarily unavailable. Please try again shortly.",
      });
    }

    const otpKey = getOtpKey(emailId);
    const cooldownKey = getOtpCooldownKey(emailId);
    const rawPending = await redisClient.get(otpKey);

    if (!rawPending) {
      return res.status(400).json({
        message: "Verification code expired or not found. Please sign up again.",
      });
    }

    const pending = JSON.parse(rawPending);

    if (!verifyOtpHash(emailId, otp, pending.otpHash)) {
      const nextAttempts = (pending.attempts || 0) + 1;
      if (nextAttempts >= MAX_OTP_ATTEMPTS) {
        await Promise.allSettled([redisClient.del(otpKey), redisClient.del(cooldownKey)]);
        return res.status(429).json({
          message: "Too many invalid verification attempts. Please register again.",
        });
      }

      const remainingTtl = await redisClient.ttl(otpKey);
      await redisClient.set(
        otpKey,
        JSON.stringify({ ...pending, attempts: nextAttempts }),
        { EX: remainingTtl > 0 ? remainingTtl : OTP_TTL_SECONDS }
      );

      const remainingAttempts = MAX_OTP_ATTEMPTS - nextAttempts;
      return res.status(400).json({
        message: `Invalid verification code. ${remainingAttempts} attempt${remainingAttempts === 1 ? "" : "s"} remaining.`,
      });
    }

    // Re-check uniqueness before creating account
    const existingUser = await User.findOne({ emailId });
    if (existingUser) {
      await Promise.allSettled([redisClient.del(otpKey), redisClient.del(cooldownKey)]);
      return res.status(400).json({ message: "User with this email already exists" });
    }

    const newUser = new User({
      firstName: pending.firstName,
      ...(pending.lastName ? { lastName: pending.lastName } : {}),
      emailId: pending.emailId,
      password: pending.passwordHash,
      role: "user",
    });

    await newUser.save();
    await Promise.allSettled([redisClient.del(otpKey), redisClient.del(cooldownKey)]);

    issueAuthCookie(res, newUser);

    return res.status(201).json({
      message: "Email verified and user registered successfully",
      user: formatUserResponse(newUser),
    });
  } catch (err) {
    if (err.code === 11000) {
      return res.status(400).json({ message: "User with this email already exists" });
    }
    return res.status(400).json({ message: err.message });
  }
};

// Resend Signup OTP Controller
const resendOtp = async (req, res) => {
  try {
    const emailId = normalizeEmail(req.body.emailId || req.body.email);

    if (!emailId || !validator.isEmail(emailId)) {
      return res.status(400).json({ message: "Please enter a valid email address" });
    }

    if (!redisClient.isReady) {
      return res.status(503).json({
        message: "Verification service is temporarily unavailable. Please try again shortly.",
      });
    }

    const otpKey = getOtpKey(emailId);
    const cooldownKey = getOtpCooldownKey(emailId);

    const rawPending = await redisClient.get(otpKey);
    if (!rawPending) {
      return res.status(400).json({
        message: "Registration session expired. Please sign up again.",
      });
    }

    const hasCooldown = await redisClient.get(cooldownKey);
    if (hasCooldown) {
      const ttl = await redisClient.ttl(cooldownKey);
      const waitSeconds = ttl > 0 ? ttl : OTP_COOLDOWN_SECONDS;
      return res.status(429).json({
        message: `Please wait ${waitSeconds}s before requesting a new code.`,
        retryAfter: waitSeconds,
      });
    }

    const pending = JSON.parse(rawPending);
    const otp = generateOtpCode();

    await redisClient.set(
      otpKey,
      JSON.stringify({
        ...pending,
        otpHash: hashOtp(emailId, otp),
        attempts: 0,
      }),
      { EX: OTP_TTL_SECONDS }
    );
    await redisClient.set(cooldownKey, "1", { EX: OTP_COOLDOWN_SECONDS });

    try {
      await sendOtpEmail({ to: emailId, firstName: pending.firstName, otp });
    } catch (emailErr) {
      await redisClient.del(cooldownKey).catch(() => {});
      console.error("Failed to resend signup OTP email:", emailErr.message);
      return res.status(502).json({
        message: "Failed to resend verification email. Please try again shortly.",
      });
    }

    return res.status(200).json({
      message: `A new verification code has been sent to ${emailId}`,
      emailId,
    });
  } catch (err) {
    return res.status(400).json({ message: err.message });
  }
};

// Login Controller
const login = async (req, res) => {
  try {
    const { password } = req.body;
    const emailId = normalizeEmail(req.body.emailId || req.body.email);

    // 1. Validate login input
    validateLoginData({ emailId, password });

    // 2. Find user by email
    const user = await User.findOne({ emailId });
    if (!user) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // 3. Verify password
    const isPasswordValid = await bcrypt.compare(password, user.password);
    if (!isPasswordValid) {
      return res.status(400).json({ message: "Invalid credentials" });
    }

    // 4. Create JWT token & store in HTTP-only cookie (expires in 1 hour)
    issueAuthCookie(res, user);

    res.status(200).json({
      message: "Login successful",
      user: formatUserResponse(user),
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// Logout Controller
const logout = async (req, res) => {
  try {
    const token = req.token || req.cookies?.token;

    if (token) {
      const decoded = jwt.decode(token);
      if (decoded && decoded.exp) {
        const currentTime = Math.floor(Date.now() / 1000);
        const remainingTime = decoded.exp - currentTime;

        if (remainingTime > 0) {
          // Store token in Redis blacklist for the remaining TTL
          await redisClient.set(`token:${token}`, "blacklisted", {
            EX: remainingTime,
          });
        }
      }
    }

    // Clear token cookie with matching cross-origin security options
    res.cookie("token", null, getCookieOptions({
      expires: new Date(Date.now()),
    }));

    res.status(200).json({ message: "Logout successful" });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// Admin Register Controller (only accessible by an authenticated admin)
const adminRegister = async (req, res) => {
  try {
    const { firstName, lastName, password } = req.body;
    const emailId = req.body.emailId || req.body.email;

    // 1. Validate request data
    validateSignUpData({ firstName, lastName, emailId, password });

    // 2. Check if user already exists
    const existingUser = await User.findOne({ emailId });
    if (existingUser) {
      return res.status(400).json({ message: "User with this email already exists" });
    }

    // 3. Hash the password
    const passwordHash = await bcrypt.hash(password, 10);

    // 4. Create and save new admin user
    const newAdmin = new User({
      firstName,
      lastName,
      emailId,
      password: passwordHash,
      role: "admin",
    });

    await newAdmin.save();

    res.status(201).json({
      message: "Admin registered successfully",
      user: {
        id: newAdmin._id,
        firstName: newAdmin.firstName,
        lastName: newAdmin.lastName,
        emailId: newAdmin.emailId,
        role: newAdmin.role,
      },
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// Delete Profile Controller (User deletes their own account)
const deleteProfile = async (req, res) => {
  try {
    const userId = req.user._id;

    // Check if target user exists in database
    const user = await User.findById(userId).select("-password");
    if (!user) {
      return res.status(404).json({ message: "User not found." });
    }

    // 1. Delete all submissions made by this user
    const submissionDeleteResult = await Submission.deleteMany({
      userId,
    });

    // 2. Delete the user
    await User.findByIdAndDelete(userId);

    // 3. Blacklist token in Redis and clear cookie
    const token = req.token || req.cookies?.token;
    if (token) {
      const decoded = jwt.decode(token);
      if (decoded && decoded.exp) {
        const currentTime = Math.floor(Date.now() / 1000);
        const remainingTime = decoded.exp - currentTime;
        if (remainingTime > 0) {
          await redisClient.set(`token:${token}`, "blacklisted", {
            EX: remainingTime,
          });
        }
      }
    }
    res.clearCookie("token", getCookieOptions());

    res.status(200).json({
      message: "Profile and all associated submissions deleted successfully.",
      deletedUser: {
        id: user._id,
        emailId: user.emailId,
        firstName: user.firstName,
      },
      deletedSubmissionsCount: submissionDeleteResult.deletedCount,
    });
  } catch (err) {
    res.status(400).json({ message: err.message });
  }
};

// Check Auth Controller (gracefully checks auth status without throwing 401 in browser console)
const checkAuth = async (req, res) => {
  try {
    const token = req.cookies.token || req.headers.authorization?.replace("Bearer ", "");

    if (!token) {
      return res.status(200).json({
        authenticated: false,
        user: null,
      });
    }

    // Check if token is blacklisted in Redis
    const isBlacklisted = await redisClient.get(`token:${token}`);
    if (isBlacklisted) {
      return res.status(200).json({
        authenticated: false,
        user: null,
      });
    }

    // Verify JWT token
    const decodedObj = jwt.verify(token, process.env.JWT_SECRET);

    // Find user in database
    const user = await User.findById(decodedObj._id).select("-password");
    if (!user) {
      return res.status(200).json({
        authenticated: false,
        user: null,
      });
    }

    res.status(200).json({
      authenticated: true,
      user: {
        id: user._id,
        firstName: user.firstName,
        lastName: user.lastName,
        emailId: user.emailId,
        role: user.role,
      },
    });
  } catch (err) {
    // If token is expired or invalid, return unauthenticated state cleanly
    return res.status(200).json({
      authenticated: false,
      user: null,
    });
  }
};

module.exports = {
  register,
  verifyOtp,
  resendOtp,
  login,
  logout,
  adminRegister,
  deleteProfile,
  checkAuth,
};
