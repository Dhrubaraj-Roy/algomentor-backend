# AlgoMentor

AlgoMentor is a full-stack coding practice, real-time code evaluation, and AI-guided DSA mentoring platform built step by step from scratch. It includes the backend API, asynchronous code judging workers, database persistence, video explanations, and AI tutoring.

Architecture Diagram:
TLDraw - https://www.tldraw.com/f/-1wZ1l0c492YWuhoW7-cT?d=v23.-15.1420.962.page

---

## Tech Stack

### Languages & Runtime
![NodeJS](https://img.shields.io/badge/Node.js-339933?style=for-the-badge&logo=nodedotjs&logoColor=white)
![Express.js](https://img.shields.io/badge/Express.js-000000?style=for-the-badge&logo=express&logoColor=white)

### Databases & Cache
![MongoDB](https://img.shields.io/badge/MongoDB-4EA94B?style=for-the-badge&logo=mongodb&logoColor=white)
![Mongoose](https://img.shields.io/badge/Mongoose-880000?style=for-the-badge&logo=mongoose&logoColor=white)
![Redis](https://img.shields.io/badge/Redis-DC382D?style=for-the-badge&logo=redis&logoColor=white)

### Authentication & Security
![JWT](https://img.shields.io/badge/JWT-black?style=for-the-badge&logo=JSON%20web%20tokens)
![Bcrypt](https://img.shields.io/badge/Bcrypt-5A5A5A?style=for-the-badge&logo=letsencrypt&logoColor=white)
![Cookies](https://img.shields.io/badge/HTTP--Only%20Cookies-F89820?style=for-the-badge&logo=cookiecutter&logoColor=white)
![Validator](https://img.shields.io/badge/Validator.js-CB3837?style=for-the-badge&logo=npm&logoColor=white)

### Utilities & Tools
![Dotenv](https://img.shields.io/badge/.ENV-ECD53F?style=for-the-badge&logo=dotenv&logoColor=black)
![Axios](https://img.shields.io/badge/Axios-5A29E4?style=for-the-badge&logo=axios&logoColor=white)
![Nodemon](https://img.shields.io/badge/Nodemon-76D04B?style=for-the-badge&logo=nodemon&logoColor=white)
![Cloudinary](https://img.shields.io/badge/Cloudinary-3448C5?style=for-the-badge&logo=cloudinary&logoColor=white)

### AI & LLM Engine
![Groq](https://img.shields.io/badge/Groq_API-F05A28?style=for-the-badge&logo=fastapi&logoColor=white)
![Qwen](https://img.shields.io/badge/Qwen_2.5-611f69?style=for-the-badge&logo=openai&logoColor=white)

---

## Project Timeline and Progress Log

I am documenting my progress with dates as I build each part of the system step by step.

### Milestone 1: Project Setup and Authentication Backend
- Date: October 29, 2026
- What I completed:
  1. Initialized the project and planned the architecture on TLDraw.
  2. Created the User schema in Mongoose with firstName, lastName, emailId, and password.
  3. Built the validation module to check inputs for registration and login before touching the database.
  4. Implemented controllers for user registration (with bcrypt password hashing), user login (with JWT authentication), and user logout (clearing the HTTP-only cookie).
  5. Setup the MongoDB connection with environment variable configuration (.env).
  6. Tested the register, login, and logout endpoints successfully.

### Milestone 2: Auth Middleware & Redis Token Blacklisting
- Date: October 30, 2026
- What I completed:
  1. Created a reusable `userAuth` middleware to protect private routes.
  2. Integrated Redis to handle JWT token blacklisting when a user logs out.
  3. Stored blacklisted tokens with a dynamic TTL (Time-To-Live) matching their remaining expiry time, so Redis cleans them up automatically without taking up extra memory.
  4. Updated the login system so tokens expire in 1 hour (down from 24 hours) for better security.
  5. Added a protected `GET /profile` endpoint to verify the middleware and fetch logged-in user details.
  6. Strengthened signup validation using `validator.isStrongPassword`.
  7. Updated server initialization to connect to both MongoDB and Redis before starting the Express server.

### Milestone 3: Role-Based Access Control (User & Admin Roles)
- Date: October 30, 2026
- What I completed:
  1. Added a `role` field to the User schema (`user` or `admin`, defaulting to `user`).
  2. Enforced that public signups (`POST /register`) can only create accounts with the `user` role to prevent unauthorized privilege escalation.
  3. Included the `role` inside the JWT payload and user login/register responses.
  4. Created an `adminAuth` middleware to restrict administrative routes to users who have `role === 'admin'`.
  5. Added a protected `POST /admin/register` endpoint (chained with `userAuth` and `adminAuth`) so existing admins can create new admin accounts.
  6. Built a CLI script `scripts/makeAdmin.js` and added `npm run make-admin <email>` to bootstrap the initial admin directly in the database.

### Milestone 4: Problem Management API (CRUD Coding Problems)
- Date: October 30, 2026
- What I completed:
  1. Created the `Problem` schema in Mongoose with title, description, difficulty level, tags, visible test cases, hidden test cases, starter code per language, and reference to the problem creator.
  2. Built admin controllers to create, update, and delete coding problems.
  3. Built public controllers to fetch all problems with query filters (`difficulty` and `tag`), and view a single problem by ID.
  4. Implemented data privacy for test cases: `hiddenTestCases` are strictly excluded from public responses (`.select("-hiddenTestCases")`) so users cannot peek at the test suite.
  5. Built the problem submission route (`POST /problem/solve/:id`) for authenticated users to submit code for evaluation.
  6. Mounted all problem endpoints under `/problem` in `index.js`.

### Milestone 5: OnlineCompiler (Judge0-Compatible API) Integration & Problem Verification
- Date: October 31, 2026
- What I completed:
  1. Added `referenceSolution` to the `Problem` schema with `language` and `completeCode`.
  2. Integrated OnlineCompiler.io as a Judge0-compatible execution provider via Axios (`POST /submissions/batch` and `GET /submissions/batch?tokens=...`).
  3. Built `utils/problem.service.js` with `getLanguageById`, `submitBatch`, `getBatchResults`, and `wait`.
  4. Restricted supported languages strictly to **C++** (ID: 105) and **Python** (ID: 113) for performance and consistency.
  5. Configured `ONLINECOMPILER_API_KEY` and `JUDGE0_URL` in `.env`.
  6. Updated `createProblem` to dynamically construct batch submissions of reference solutions against all visible and hidden test cases.
  7. Implemented an asynchronous polling mechanism (1-second intervals) that waits until submissions finish processing (Status 1: In Queue, Status 2: Processing).
  8. Enforced verification: every reference solution test run must return Status 3 (`Accepted`). If any test case fails or produces an error, problem creation is rejected with detailed error feedback.
  9. Excluded `referenceSolution` and `hiddenTestCases` from public problem views to safeguard test suite integrity.

### Milestone 6: Problem Pagination, ObjectId Validation & Submission Schema Architecture
- Date: October 31, 2026
- What I completed:
  1. Built a reusable `isValidObjectId` validator in `utils/validator.js` and plugged it into all ID-based endpoints (`updateProblem`, `deleteProblem`, `getProblemById`, `solveProblem`) to eliminate unhandled `CastError` exceptions and return clean 400 Bad Request responses.
  2. Implemented pagination on `GET /problem/all` (`getAllProblems`) with query parameters `page` (default: 1) and `limit` (default: 10), returning pagination metadata (`page`, `limit`, `totalPages`, `totalProblems`, `count`, `problems`).
  3. Added language support validation in `updateProblem` to ensure any modified `referenceSolution` adheres strictly to supported languages (C++ and Python).
  4. Designed and created the `Submission` Mongoose model (`models/submission.model.js`) to capture user code submissions, status verdicts, runtime metrics (`time` in seconds, `memory` in KB), test case counters (`testCasesPassed`, `totalTestCases`), error messages, and compound indexes for fast history queries.

### Milestone 7: Code Submission Engine & Field Allowlisting Security
- Date: November 1, 2026
- Corresponding Commit: `7ac038d` (*implement submit code functionality*)
- What I completed:
  1. Created `controllers/submission.controller.js` and `routes/submitCode.js` (`POST /submit/:problemId`).
  2. Designed the two-stage submission workflow: persists the initial submission into MongoDB with status `"Pending"` first to guarantee audit durability, then dispatches batch evaluation to OnlineCompiler.
  3. Implemented a 1-second asynchronous polling loop to wait out Judge0 queuing and compilation states.
  4. Mapped Judge0 status codes to the `Submission` model enum (`Accepted`, `Wrong Answer`, `Time Limit Exceeded`, `Runtime Error`, `Compilation Error`).
  5. Refactored `getProblemById` and `getAllProblems` from field blocklisting (`-hiddenTestCases`) to **field allowlisting** (`PUBLIC_PROBLEM_FIELDS`) adhering to the Principle of Least Privilege / Default Deny.

### Milestone 8: Unique Solved Problems Tracker (`problemsSolved`)
- Date: November 1, 2026
- Corresponding Commit: `7fa89ac` (*implement a unique problem-solved page*)
- What I completed:
  1. Updated the `User` schema in `models/user.js` with `problemsSolved` referencing the `Problem` collection.
  2. Integrated MongoDB's atomic `$addToSet` operator in `submitCode` so problem IDs are recorded only when a submission achieves the `"Accepted"` verdict, strictly avoiding duplicate entries.
  3. Built the `getSolvedProblems` controller and exposed `GET /problem/solved` (protected by `userAuth`).
  4. Configured population to return only necessary display fields (`_id`, `title`, `difficulty`, `tags`).
  5. Implemented historical backwards-compatibility sync from the `Submission` collection.

### Milestone 9: Run Code Engine (Zero-Persistence Execution)
- Date: November 1, 2026
- Corresponding Commit: `748037d` (*Implement run code functionality*)
- What I completed:
  1. Created `runCode` in `controllers/submission.controller.js` and mounted `POST /problem/run/:problemId` in `routes/problem.js`.
  2. Designed a lightweight, zero-database execution engine: evaluates code strictly in memory and compiler without creating records in `Submission` or modifying `problemsSolved`.
  3. Restricted test execution to visible example test cases (`visibleTestCases`) only.
  4. Formatted response to return detailed per-testcase results including input, expected output, user's actual output (`stdout`), runtime, and any compiler/runtime errors so users can test before official submission.

### Milestone 10: Profile Deletion with Cascading Submissions Cleanup
- Date: November 2, 2026
- What I completed:
  1. Built the `deleteProfile` controller in `controllers/userAuth.js` and mounted `DELETE /profile` in `routes/auth.js`.
  2. Implemented profile deletion directly using the authenticated user ID (`req.user._id`).
  3. Integrated cascading cleanup using `Submission.deleteMany({ userId: req.user._id })` to permanently purge all code submissions tied to the deleted account.
  4. Configured session invalidation: immediately blacklists the JWT in Redis for its remaining TTL and clears the HTTP-only cookie.
  5. Enforced 100% strict parameter separation across controllers, eliminating unnecessary fallback chains (`|| req.params.id || req.body.problemId`) in `submitCode` and `runCode`.

### Milestone 11: Problem Submissions Retrieval with Compound Index Optimization
- Date: November 2, 2026
- What I completed:
  1. Created compound indexes `{ userId: 1, problemId: 1, createdAt: -1 }` and `{ userId: 1, problemId: 1 }` on `models/submission.model.js` for fast filtered and sorted queries.
  2. Implemented `getUserProblemSubmissions` in `controllers/submission.controller.js` to retrieve all historical submissions for a problem by the logged-in user (`req.user._id` and `req.params.problemId`).
  3. Enforced strict parameter separation with `const { problemId } = req.params;` alongside ObjectId validation.
  4. Mounted `GET /submit/:problemId` in `routes/submitCode.js`.

### Milestone 12: Authentication Status Endpoint (`/check`), Auto-Session on Signup & CORS Configuration
- Date: November 4, 2026
- What I completed:
  1. Installed and configured `cors` middleware in `index.js` with `credentials: true` and `origin: process.env.CLIENT_URL || "http://localhost:5173"` to permit secure cross-origin requests and HTTP-only cookie exchange with the React frontend.
  2. Implemented the `checkAuth` controller in `controllers/userAuth.js` and mounted `GET /check` in `routes/auth.js`.
  3. Designed `checkAuth` to verify existing sessions gracefully without throwing 401 exceptions in the client console: returns `{ authenticated: true, user }` if the session is valid, and `{ authenticated: false, user: null }` if no token or an expired/blacklisted token is provided.
  4. Updated `register` in `controllers/userAuth.js` to automatically create a signed JWT and set the HTTP-only `token` cookie upon successful account registration, seamlessly authenticating newly registered users without requiring a secondary manual login step.

### Milestone 13: AI DSA Teacher Engine (`/chat`), Dynamic Context Injection & Strict Authentication
- Date: November 12, 2026
- What I completed:
  1. Built the AI chat router (`routes/chat.js`) and controller (`controllers/chat.controller.js`), mounting `app.use("/chat", chatRouter)` in `index.js`.
  2. Enforced strict authentication: secured `POST /chat` with `userAuth` middleware, rejecting any unauthenticated or invalid session with `401 Unauthorized`. Only authenticated users in the database can access the AI chatbot.
  3. Integrated Groq API (`AI_CHAT_BOT` key) with `qwen/qwen3.8-27b` and `openai/gpt-oss-120b` fallback models.
  4. Built dynamic system prompt generation (`buildSystemPrompt`):
     - Injects active problem context (`problemTitle`, `problemDescription`).
     - Injects student's live editor code (`currentCode`, `language`).
     - Personalizes prompts by addressing students by their registered name (`user.firstName`).
     - Enforces the **Polite & Encouraging DSA Mentor** persona: patient, warm, and supportive while delivering 100% accurate Big-O analysis, edge-case reviews, and guided algorithmic pattern hints.
  5. Maintained conversational history tracking (last 6 exchanges) for context retention across turns.

### Milestone 14: Solution Video Uploading System with Cloudinary & Dynamic Thumbnails
- Date: November 18, 2026
- What I completed:
  1. Integrated Cloudinary v2 SDK (`config/cloudinary.js`) for secure direct video storage and dynamic URL transformations.
  2. Created the `Video` schema in `models/video.model.js` with `problemId` (unique), `userId`, `videoUrl`, `publicId`, `thumbnailUrl`, `duration`, `format`, and `bytes`.
  3. Implemented `getUploadSignature` in `controllers/video.controller.js` to securely sign direct-to-Cloudinary upload requests with custom public ID naming conventions (`problem_<problemId>_<timestamp>`).
  4. Implemented `saveVideometadata` to verify problem existence, enforce one solution video per problem, generate dynamic video thumbnails on the go using Cloudinary transformations, and save video records.
  5. Implemented `deleteVideo` using Cloudinary's `destroy` command (`cloudinary.uploader.destroy(publicId, { resource_type: "video" })`) to purge cloud assets and remove MongoDB records.
  6. Implemented `getVideoByProblemId` allowing authenticated users to fetch and watch solution videos by problem ID.
  7. Created `routes/videoCreator.js` with admin protection (`userAuth` + `adminAuth`) on create, save, and delete routes, and mounted it in `index.js` under `/video` and `/videoCreator`.

### Milestone 15: Production-Ready Background Job Queue (BullMQ + Redis) & Real-Time SSE Streams
- Date: November 24, 2026
- What I completed:
  1. Resolved the critical "Hanging Waiter" Trap (synchronous 15-second polling in HTTP handlers) in `controllers/submission.controller.js` and `controllers/problem.controller.js`.
  2. Integrated BullMQ (`config/queue.js`) with Redis for asynchronous code evaluation (`submissionQueue`) and problem verification (`problemVerificationQueue`) with exponential backoff retries (`attempts: 3`).
  3. Refactored `submitCode` to persist initial submissions as `"Pending"` in MongoDB and enqueue them into Redis, immediately returning `HTTP 202 Accepted` with `{ submissionId, status: "Queued" }` in ~20ms, completely eliminating HTTP 504 Gateway Timeouts.
  4. Built `workers/submission.worker.js` and `workers/problem.worker.js` to process compilation and execution against Judge0 in isolated background processes with concurrency control (`concurrency: 5`).
  5. Implemented Server-Sent Events (SSE) streaming endpoint (`GET /submit/events/:submissionId`) pushing real-time evaluation verdicts with periodic `: keep-alive` heartbeats to prevent proxy disconnection.
  6. Added polling fallback endpoint (`GET /submit/status/:submissionId`) for clients behind proxies blocking persistent streams.
  7. Updated `Problem` schema with `isVerified`, `verificationStatus`, and `verificationError`, adopting the non-destructive Draft/Verification pattern during problem creation.
  8. Configured graceful process shutdown (`SIGINT` / `SIGTERM`) in `index.js` to drain BullMQ workers cleanly without leaving zombie jobs.
  9. Attached a non-fatal `'error'` event listener and exponential reconnection strategy to `redisClient` in `config/redis.js`, resolving the "Sudden Death" crash where Redis blips terminated the Node.js process.
  10. Fixed the "Rejected Cookie" Trap in `controllers/userAuth.js` by configuring dynamic cross-origin cookie security flags (`secure: true` and `sameSite: 'none'` in production; `sameSite: 'lax'` on localhost), ensuring cross-domain session persistence between frontend and backend hosts.

### Milestone 16: Distributed Redis Rate Limiting & Proxy Trust Hardening
- Date: November 25, 2026
- What I completed:
  1. Installed `express-rate-limit` (`^8.7.5`) and built `middleware/rateLimiter.js` with a custom `RedisRateLimitStore` backed by the shared Redis client and an atomic Lua script (`INCR` + `PEXPIRE`/`PTTL`) for consistent rate-limit counters across multiple server instances.
  2. Configured `createRateLimiter` with standard `RateLimit-*` headers, fail-open behavior (`passOnStoreError: true`) when Redis is temporarily unavailable, and uniform `429` JSON responses (`{ status: 429, message, retryAfter }`).
  3. Implemented and mounted three dedicated rate limiters:
     - `authRateLimiter` (10 requests / 15 min per IP, prefix `rl:auth:`) on `POST /register` and `POST /login` in `routes/auth.js`.
     - `chatRateLimiter` (5 requests / 1 min per user ID with IP fallback, prefix `rl:chat:`) after `userAuth` on `POST /chat` and `POST /chat/chat` in `routes/chat.js`.
     - `submissionRateLimiter` (15 requests / 1 min per user ID with IP fallback, prefix `rl:submission:`) after `userAuth` on `POST /submit/:problemId` in `routes/submitCode.js`.
  4. Configured `app.set("trust proxy", ...)` in `index.js` (defaulting to `1` hop via `TRUST_PROXY` in `.env`) so `req.ip` resolves accurately behind reverse proxies without allowing IP spoofing.
  5. Updated `handleChat` in `controllers/chat.controller.js` to propagate upstream `429` and `503` statuses from Groq instead of returning `500` for rate-limit or service-unavailable responses.

### Milestone 17: Problem Collection Indexing (`models/problem.model.js`)
- Date: November 26, 2026
- What I completed:
  1. Added compound index `{ difficulty: 1, tags: 1 }` on `problemSchema` to eliminate full collection scans (`COLLSCAN`) when filtering problems by `difficulty` alone or `difficulty` + `tags`.
  2. Added multikey index `{ tags: 1 }` to serve tag-only filter queries efficiently without `difficulty` as a leading prefix.
  3. Added text index `{ title: "text" }` to support keyword search on problem titles.

### Milestone 18: Global Error Handling & Process Crash Protection (`index.js`)
- Date: November 26, 2026
- What I completed:
  1. Added a centralized 4-argument Express error-handling middleware (`app.use((err, req, res, next) => ...)`) after all routes so unhandled errors and malformed JSON payloads (`entity.parse.failed`) return clean JSON responses instead of hanging requests.
  2. Masked internal `5xx` error messages when `NODE_ENV === "production"` and delegated to `next(err)` when `res.headersSent` is already true.
  3. Registered process-level `uncaughtException` and `unhandledRejection` handlers and unified graceful shutdown (`shutdown`) across `SIGINT`, `SIGTERM`, and `unhandledRejection`, draining HTTP connections, BullMQ workers, Redis, and Mongoose with a 5-second timeout fallback.
  4. Updated `startServer()` to exit with `process.exit(1)` on startup failure instead of leaving a dead zombie process running.

### Milestone 19: Security Headers (`helmet`) & Request Body Size Limits (`index.js`)
- Date: November 26, 2026
- What I completed:
  1. Installed `helmet` (`^8.3.0`) and mounted `app.use(helmet())` in `index.js` to strip `X-Powered-By` and enforce HTTP security headers (clickjacking, MIME-type sniffing protection, etc.).
  2. Configured `express.json({ limit: "1mb" })` to block oversized JSON payloads from exhausting Node.js memory.
  3. Added an explicit `entity.too.large` branch in the global error middleware to return a clean `413` JSON response when payloads exceed 1MB.

### Milestone 20: Password Projection Hardening (`middleware/userAuth.js` & Controllers)
- Date: November 26, 2026
- What I completed:
  1. Updated `middleware/userAuth.js` to project `.select("-password")` on `User.findById(...)` so hashed passwords are never loaded onto `req.user` or exposed on routes like `GET /profile`.
  2. Added `.select("-password")` to non-login user lookups in `controllers/userAuth.js` (`deleteProfile`, `checkAuth`) and `controllers/submission.controller.js` (`getSolvedProblems`).

---

## What I Built So Far

### 1. User Schema (models/user.js)
Created a Mongoose schema for users with the following fields:
- firstName: String (required)
- lastName: String (optional)
- emailId: String (required, unique, lowercase, trimmed)
- password: String (required, stored as a bcrypt hash)
- role: String (enum: `["user", "admin"]`, default: `"user"`)
- problemsSolved: Array of ObjectIds (references to `Problem`, storing unique solved problems without duplicates)

### 2. Problem Schema (models/problem.model.js)
Created a Mongoose schema for coding problems with the following fields:
- title: String (required, trimmed)
- description: String (required, trimmed)
- difficulty: String (required, enum: `["easy", "medium", "hard"]`)
- tags: Array of strings (e.g., `["array", "two-pointers"]`)
- visibleTestCases: Array of public example test cases shown to users:
  - input: String (required)
  - output: String (required)
  - explanation: String (optional)
- hiddenTestCases: Array of test cases used by the judge to evaluate code (never exposed to normal users):
  - input: String (required)
  - output: String (required)
- startCode: Array of boilerplate starter templates:
  - language: String (e.g., `"python"`, `"cpp"`)
  - initialCode: String
- referenceSolution: Array of complete reference solutions per language:
  - language: String (e.g., `"python"`, `"cpp"`)
  - completeCode: String
- problemCreator: ObjectId (reference to `User`, required)
- Indexes: `{ difficulty: 1, tags: 1 }` (compound), `{ tags: 1 }` (multikey), and `{ title: "text" }` (text search) to prevent full collection scans on filtered and search queries.

### 3. Submission Schema (models/submission.model.js)
Created a Mongoose schema for code evaluation submissions with the following fields:
- userId: ObjectId (reference to `User`, required, indexed)
- problemId: ObjectId (reference to `Problem`, required, indexed)
- code: String (required)
- language: String (enum: `["cpp", "python"]`, required)
- status: String (enum: `["Pending", "Accepted", "Wrong Answer", "Time Limit Exceeded", "Memory Limit Exceeded", "Compilation Error", "Runtime Error", "Internal Error"]`, default: `"Pending"`)
- time: Number (execution time in seconds, default: 0)
- memory: Number (memory consumed in KB, default: 0)
- testCasesPassed: Number (default: 0)
- totalTestCases: Number (default: 0)
- errorMessage: String (details of runtime or execution error, optional)
- compileOutput: String (compiler error logs or warnings, optional)
- Compound indexes (`{ userId: 1, problemId: 1, createdAt: -1 }`, `{ userId: 1, problemId: 1 }`, and `{ createdAt: -1 }`) for fast sorted lookup of user submissions per problem.

### 4. Video Schema (models/video.model.js)
Created a Mongoose schema for problem solution videos with the following fields:
- problemId: ObjectId (reference to `Problem`, required, unique: true, indexed) — guarantees strictly one solution video per problem.
- userId: ObjectId (reference to `User`, required) — the administrator who uploaded the video.
- videoUrl: String (required, Cloudinary secure video playback URL).
- publicId: String (required, unique, Cloudinary asset identifier required for deletion via the `destroy` command).
- thumbnailUrl: String (Cloudinary on-the-fly generated poster image URL).
- duration: Number (video runtime in seconds, default: 0).
- format: String (e.g., `"mp4"`, `"webm"`).
- bytes: Number (file size in bytes).
- Timestamps (`createdAt`, `updatedAt`).

### 5. Problem Service & OnlineCompiler Judge0 API (utils/problem.service.js)
Created utility functions to interface with the code execution engine via Axios:
- getLanguageById: Maps language names to compiler IDs (C++: 105, Python: 113).
- submitBatch: Posts a batch of submissions to OnlineCompiler (`POST https://api.onlinecompiler.io/api/judge0/submissions/batch`).
- getBatchResults: Retrieves execution results by tokens (`GET /submissions/batch?tokens=...`).
- wait: Promisified timer used for 1-second polling intervals while waiting for compiler execution.
- getHeaders: Authenticates requests using `process.env.ONLINECOMPILER_API_KEY`.

### 5. Input Validation (utils/validator.js)
Created helper functions to validate incoming request data before hitting the database:
- isValidObjectId: Validates whether a given ID string is a valid MongoDB ObjectId format.
- validateSignUpData: Checks that first name is provided, email is valid, and password is strong (contains uppercase, lowercase, number, and special character).
- validateLoginData: Checks that email format is valid and password is provided.

### 6. Authentication Controllers (controllers/userAuth.js)
- register: Validates input data, checks if the email already exists, hashes the password using bcrypt (10 rounds), strictly assigns `role: "user"`, creates an active JWT session stored in an HTTP-only cookie, and saves the new user to MongoDB.
- login: Finds user by email, verifies password with bcrypt, creates a signed JWT token containing user ID, email, and role (expires in 1 hour), and stores it in an HTTP-only cookie.
- checkAuth: Inspects the incoming JWT cookie/header and validates it against the Redis blacklist. If valid, returns `{ authenticated: true, user }`; if absent, expired, or blacklisted, returns `{ authenticated: false, user: null }` without triggering client-side network error logs.
- logout: Extracts the token, calculates how much time it has left before expiration, adds it to the Redis blacklist with that exact TTL, and clears the cookie.
- adminRegister: An admin-only controller that registers another admin account with `role: "admin"` and hashed password.
- deleteProfile: Deletes the authenticated user's profile and cascades to delete all associated submissions. Automatically blacklists the JWT token in Redis and clears cookies upon deletion.

### 7. Problem Controllers (controllers/problem.controller.js)
- createProblem (Admin only): Validates required fields, compiles reference solutions and test cases into a batch submission for OnlineCompiler, polls every 1 second until compilation finishes, verifies Status 3 (`Accepted`) across all test cases, links the problem to the admin, and saves to MongoDB.
- updateProblem (Admin only): Validates MongoDB ObjectId format, accepts partial updates via `PATCH` or `PUT`, ensures only allowed fields (including `referenceSolution`) are modified, and re-validates data.
- deleteProblem (Admin only): Validates MongoDB ObjectId format, finds and deletes a problem by ID from MongoDB.
- getAllProblems (Public): Returns a paginated list of all problems (default: 10 per page) using field allowlisting for public safety.
- getProblemById (Public): Validates MongoDB ObjectId format and uses field allowlisting (positive selection) so hidden test cases and reference solutions are strictly hidden from non-admin viewers.
- solveProblem (Protected - User login required): Validates MongoDB ObjectId format, receives code and language from the user for execution.

### 8. Submission & Execution Controllers (controllers/submission.controller.js)
- submitCode: Handles code submissions. Saves the initial submission to MongoDB with status `"Pending"` first, executes the batch against all test cases on OnlineCompiler, polls results, records peak runtime and memory, and automatically adds the problem ID to the user's `problemsSolved` list using `$addToSet` upon `Accepted`.
- runCode: Executes code against visible/example test cases only with zero database writes (does not save to `Submission` or modify `problemsSolved`). Returns detailed per-testcase input, expected output, and stdout for instant pre-submission feedback.
- getSolvedProblems: Retrieves all unique problems solved by the authenticated user, returning `_id`, `title`, `difficulty`, and `tags`, with automatic sync from the `Submission` collection.
- getUserProblemSubmissions: Retrieves all historical submissions for a specific problem submitted by the logged-in user, backed by the `{ userId: 1, problemId: 1, createdAt: -1 }` compound index for fast retrieval.

### 9. Middlewares (middleware/)
- `middleware/userAuth.js`:
  1. Reads the token from either the HTTP-only cookie or the `Authorization: Bearer <token>` header.
  2. Checks Redis to see if the token is blacklisted. If blacklisted, rejects the request immediately.
  3. Verifies the JWT token using `JWT_SECRET`.
  4. Finds the user in MongoDB by ID while excluding the hashed password (`.select("-password")`).
  5. Attaches `user` and `token` to the request object (`req.user`, `req.token`) and calls `next()`.
- `middleware/adminAuth.js`:
  1. Runs after `userAuth`.
  2. Verifies that `req.user.role === "admin"`.
  3. If not an admin, rejects with a `403 Forbidden` response.
- `middleware/rateLimiter.js`:
  1. Implements `RedisRateLimitStore` using an atomic Lua script (`INCR` + `PEXPIRE`/`PTTL`) so counters are shared across Node.js instances, with `passOnStoreError: true` to fail open if Redis is unavailable.
  2. Exports `authRateLimiter` (10 req / 15 min per IP for `/register` and `/login`), `chatRateLimiter` (5 req / 1 min per user for `/chat`), and `submissionRateLimiter` (15 req / 1 min per user for `POST /submit/:problemId`).

### 10. Why and How Redis Token Blacklisting Works
JWT tokens are stateless. When a user logs out, simply deleting the cookie from their browser doesn't invalidate the token itself. If someone had copied that token, they could still make requests until it expired.

To solve this:
- On logout, I decode the token to get its expiration time (`exp`).
- I calculate the remaining seconds: `remainingTime = exp - currentTime`.
- If the token is still active, I save it in Redis as `token:<token>` with a value of `"blacklisted"` and set its TTL to `remainingTime`.
- When any protected route is accessed, `userAuth` middleware checks Redis first. If the key exists, it returns `401 Unauthorized`.
- Once the token expires naturally, Redis evicts it automatically, so memory usage stays low without any manual cleanup.

### 11. Bootstrapping Admins (scripts/makeAdmin.js)
Since creating an admin via the API requires you to already be logged in as an admin (`POST /admin/register`), there is a chicken-and-egg problem: how do you create the very first admin?

To solve this, I made a CLI helper script:
```bash
npm run make-admin user@example.com
# or
node scripts/makeAdmin.js user@example.com
```
This connects to MongoDB, finds the user by email, and sets their `role` to `"admin"`. Once you have your first admin, that admin can log in and register other admins through the API.

### 12. Server Startup (index.js & config/)
- `config/db.js`: Connects to MongoDB using Mongoose.
- `config/redis.js`: Creates and exports the Redis client configured with an attached `'error'` event listener and exponential backoff `reconnectStrategy`, preventing unhandled error events from terminating the Node.js process during network hiccups.
- `config/queue.js`: Configures BullMQ Redis queues (`submissionQueue` and `problemVerificationQueue`) and EventEmitter bus.
- `index.js`: Configures `trust proxy` (`parseTrustProxy`), applies `helmet()` security headers and `express.json({ limit: "1mb" })` payload limits, connects to MongoDB and Redis, initializes BullMQ workers, mounts the global 4-argument Express error-handling middleware (handling `400` malformed JSON and `413` oversized payloads), fails fast (`process.exit(1)`) on startup errors, and handles `uncaughtException`, `unhandledRejection`, `SIGINT`, and `SIGTERM` with unified graceful shutdown before listening on `PORT`.
- Routers mounted:
  - Auth routes: `/` (`authRouter`)
  - Problem routes: `/problem` (`problemRouter`)
  - Submission routes: `/submit` (`submitCodeRouter`)
  - AI Chat routes: `/chat` (`chatRouter`)
  - Video Solution routes: `/video` and `/videoCreator` (`videoCreatorRouter`)

### 13. AI DSA Teacher Engine (controllers/chat.controller.js & routes/chat.js)
AI-powered tutoring service delivering algorithmic critiques, problem hints, and solution breakdowns:
- **`buildSystemPrompt`**: Dynamically constructs system instructions incorporating:
  - Student profile (`user.firstName`).
  - Active problem title and description.
  - Student's current Monaco Editor code and programming language.
  - Strict pedagogical rules enforcing the Polite & Encouraging DSA Mentor persona with prompt-injection boundary protections.
- **Groq API Integration**: Queries high-performance open-weights LLMs (`qwen/qwen3.8-27b`, `openai/gpt-oss-120b`, `openai/gpt-oss-20b`) using the `AI_CHAT_BOT` environment variable.
- **Context Window Protection**: Automatically bounds problem descriptions and code snippets to 5,000 characters to prevent token overflows.
- **Protected Route**: Secured with `userAuth` middleware to ensure only authenticated users can use API quota.

### 14. Cloudinary Solution Video System (controllers/video.controller.js & routes/videoCreator.js)
Scalable cloud video solution pipeline enforcing the **one problem, one solution video** architecture:
- **`getUploadSignature`**: Generates a cryptographic digital signature using `cloudinary.utils.api_sign_request` and API secret, applying custom URL and asset naming styles (`problem_<problemId>_<timestamp>`).
- **Direct Client Uploading**: Allows the frontend to stream large videos (up to 100 MB) directly to Cloudinary's infrastructure, entirely bypassing the Node.js server memory and bandwidth bottlenecks.
- **`saveVideometadata`**: Validates problem existence, ensures duplicate video records cannot be created for the same problem, dynamically generates video thumbnails on the go via Cloudinary transformations (`format: "jpg"`, `so_auto`, `c_fill`), and persists video metadata.
- **`deleteVideo`**: Permanently destroys the video asset using Cloudinary's `destroy` command (`cloudinary.uploader.destroy(publicId, { resource_type: "video" })`) and cleans up the database record.
- **`getVideoByProblemId`**: Enables authenticated users to fetch and stream the solution video with creator metadata.

---

## Folder Structure

```
Algo Mentor backend/
├── config/
│   ├── cloudinary.js
│   ├── db.js
│   ├── queue.js
│   └── redis.js
├── controllers/
│   ├── chat.controller.js
│   ├── problem.controller.js
│   ├── submission.controller.js
│   ├── userAuth.js
│   └── video.controller.js
├── middleware/
│   ├── adminAuth.js
│   ├── rateLimiter.js
│   └── userAuth.js
├── models/
│   ├── problem.model.js
│   ├── submission.model.js
│   ├── user.js
│   └── video.model.js
├── routes/
│   ├── auth.js
│   ├── chat.js
│   ├── problem.js
│   ├── submitCode.js
│   └── videoCreator.js
├── scripts/
│   └── makeAdmin.js
├── utils/
│   ├── problem.service.js
│   └── validator.js
├── workers/
│   ├── index.js
│   ├── problem.worker.js
│   └── submission.worker.js
├── .env
├── .env.example
├── .gitignore
├── index.js
├── package.json
└── readme.md
```

---

## Environment Variables

Create a `.env` file in the root directory with the following variables:

```
PORT=3000
MONGO_URI=mongodb+srv://<username>:<password>@cluster0.mongodb.net/algomentor
JWT_SECRET=your_jwt_secret_key
REDIS_HOST=127.0.0.1
REDIS_PORT=6379
REDIS_PASS=your_redis_password
ONLINECOMPILER_API_KEY=your_onlinecompiler_api_key
JUDGE0_URL=https://api.onlinecompiler.io/api/judge0
CLIENT_URL=http://localhost:5173
AI_CHAT_BOT=your_groq_api_key
CLOUDINARY_CLOUD_NAME=your_cloudinary_cloud_name
CLOUDINARY_API_KEY=your_cloudinary_api_key
CLOUDINARY_API_SECRET=your_cloudinary_api_secret
TRUST_PROXY=1
```

---

## API Endpoints

### 1. Authentication Endpoints

#### Public
- POST /register
  Registers a new regular user account (role is always strictly `"user"`). Rate-limited to 10 requests per 15 minutes per IP (`authRateLimiter`).
  Body:
  ```json
  {
    "firstName": "John",
    "lastName": "Doe",
    "emailId": "john@example.com",
    "password": "Password@123"
  }
  ```

- POST /login
  Authenticates a user and sets an HTTP-only cookie with the JWT (valid for 1 hour). Returns user details including their `role`. Rate-limited to 10 requests per 15 minutes per IP (`authRateLimiter`).
  Body:
  ```json
  {
    "emailId": "john@example.com",
    "password": "Password@123"
  }
  ```

#### Protected (Requires User Login)
- GET /check
  Verifies whether the client has an active, valid session without throwing 401 console errors.
  Header: `Cookie: token=...` or `Authorization: Bearer <token>`
  Response (Logged In):
  ```json
  {
    "authenticated": true,
    "user": {
      "id": "672461ab...",
      "firstName": "John",
      "lastName": "Doe",
      "emailId": "john@example.com",
      "role": "user"
    }
  }
  ```
  Response (Logged Out / Expired):
  ```json
  {
    "authenticated": false,
    "user": null
  }
  ```

- GET /profile
  Fetches the logged-in user profile (including `role`).
  Header: `Cookie: token=...` or `Authorization: Bearer <token>`

- POST /logout
  Logs the user out, blacklists the token in Redis for its remaining lifetime, and clears the auth cookie.
  Header: `Cookie: token=...` or `Authorization: Bearer <token>`

- DELETE /profile
  Deletes the authenticated user's profile and automatically cascades to delete all submissions belonging to that user. Invalidates the session token in Redis and clears cookies.
  Header: `Cookie: token=...` or `Authorization: Bearer <token>`
  Response:
  ```json
  {
    "message": "Profile and all associated submissions deleted successfully.",
    "deletedUser": {
      "id": "6723b49c...",
      "emailId": "user@example.com",
      "firstName": "John"
    },
    "deletedSubmissionsCount": 5
  }
  ```

#### Admin-Only
- POST /admin/register
  Allows an authenticated admin to create another admin account.
  Protected by: `userAuth` + `adminAuth` middlewares.
  Header: `Cookie: token=...` or `Authorization: Bearer <token>`
  Body:
  ```json
  {
    "firstName": "AdminFirst",
    "lastName": "AdminLast",
    "emailId": "admin@example.com",
    "password": "Password@123"
  }
  ```

---

### 2. Problem Management Endpoints

#### Public (Anyone can view problems)
- GET /problem/all (or `/problem`)
  Lists all problems with pagination. Hidden test cases and reference solutions are excluded.
  Optional Query Filters: `?page=1&limit=10`, `?difficulty=easy`, `?tag=array`

- GET /problem/:id (or `/problem/get/:id`)
  Retrieves single problem details by ID (hidden test cases are hidden for users).

#### Protected (Requires User Login)
- GET /problem/solved
  Retrieves all unique problems solved by the authenticated user, displaying problem ID, difficulty, title, and tags.
  Protected by: `userAuth` middleware.
  Response:
  ```json
  {
    "count": 1,
    "solvedProblems": [
      {
        "_id": "672461ab711b4650cab3ad31",
        "title": "Two Sum",
        "difficulty": "easy",
        "tags": ["array", "hash-table"]
      }
    ]
  }
  ```

- GET /submit/:problemId
  Retrieves all historical submissions for a specific problem submitted by the logged-in user. Backed by a `{ userId: 1, problemId: 1, createdAt: -1 }` compound index for fast retrieval.
  Protected by: `userAuth` middleware.
  Response:
  ```json
  {
    "message": "Submissions retrieved successfully",
    "problemId": "672461ab711b4650cab3ad31",
    "problemTitle": "Two Sum",
    "userId": "6723b49c...",
    "count": 2,
    "submissions": [
      {
        "_id": "672462e78f9...",
        "userId": "6723b49c...",
        "problemId": "672461ab711b4650cab3ad31",
        "language": "python",
        "status": "Accepted",
        "time": 0.015,
        "memory": 1280,
        "testCasesPassed": 4,
        "totalTestCases": 4,
        "code": "import sys\n...",
        "createdAt": "2026-11-02T14:22:00.000Z"
      }
    ]
  }
  ```

- POST /problem/run/:problemId
  Runs code against visible/example test cases only. Does NOT store anything in the database (no submission or solve record created). Returns per-testcase input, expected output, and actual stdout so users can test before submitting.
  Protected by: `userAuth` middleware.
  Body:
  ```json
  {
    "language": "python",
    "code": "import sys\n# code here\n"
  }
  ```
  Response:
  ```json
  {
    "message": "Code run finished",
    "status": "Accepted",
    "testCasesPassed": 2,
    "totalTestCases": 2,
    "runtime": "0.012s",
    "memory": "1120 KB",
    "results": [
      {
        "testCase": 1,
        "input": "4 9\n2 7 11 15",
        "expectedOutput": "0 1\n",
        "actualOutput": "0 1\n",
        "status": "Accepted",
        "passed": true,
        "time": "0.012s",
        "memory": "1120 KB",
        "error": null
      }
    ]
  }
  ```

- POST /submit/:problemId (or `POST /problem/solve/:problemId`)
  Submits user code for evaluation. The submission is persisted in MongoDB with status "Pending" first and enqueued onto a BullMQ asynchronous Redis job queue. Responds immediately in ~20ms with HTTP 202 Accepted to prevent reverse proxy HTTP 504 timeouts. A background worker evaluates the code and pushes the result via Server-Sent Events (SSE).
  Protected by: `userAuth` + `submissionRateLimiter` (15 requests per minute per user on `/submit/:problemId`).
  Body:
  ```json
  {
    "language": "python",
    "code": "import sys\n\ndef solve():\n    # your solution code\n    pass\n\nif __name__ == '__main__':\n    solve()"
  }
  ```
  Response (HTTP 202 Accepted):
  ```json
  {
    "message": "Code submission queued for background evaluation",
    "submissionId": "672462e78f9...",
    "status": "Queued",
    "submission": {
      "id": "672462e78f9...",
      "problemId": "6723...",
      "status": "Pending",
      "time": "0s",
      "memory": "0 KB",
      "testCasesPassed": 0,
      "totalTestCases": 4,
      "errorMessage": null,
      "compileOutput": null
    }
  }
  ```

- GET /submit/events/:submissionId (or `GET /problem/solve/events/:submissionId`)
  Real-time Server-Sent Events (SSE) streaming endpoint that pushes live evaluation results as soon as the BullMQ worker completes code execution.
  Protected by: `userAuth` middleware.
  SSE Stream output:
  ```
  data: {"status":"Accepted","submission":{"id":"672462e7...","status":"Accepted","time":"0.015s","memory":"1280 KB","testCasesPassed":4,"totalTestCases":4}}
  ```

- GET /submit/status/:submissionId (or `GET /problem/solve/status/:submissionId`)
  Polling fallback endpoint to fetch the current status and evaluation result of a submission.
  Protected by: `userAuth` middleware.
  Response (HTTP 200 OK):
  ```json
  {
    "status": "Accepted",
    "submission": {
      "id": "672462e78f9...",
      "problemId": "6723...",
      "status": "Accepted",
      "time": "0.015s",
      "memory": "1280 KB",
      "testCasesPassed": 4,
      "totalTestCases": 4,
      "errorMessage": null,
      "compileOutput": null
    }
  }
  ```

- POST /chat
  Communicates with the Polite & Encouraging DSA Mentor AI chatbot. Enforces user authentication, validates/sanitizes input payloads, and injects active problem context (title, description) and student's Monaco editor code dynamically into the system prompt. Propagates upstream `429`/`503`/`504` statuses cleanly.
  Protected by: `userAuth` + `chatRateLimiter` (5 requests per minute per user).
  Body:
  ```json
  {
    "message": "Why is my code failing on [2,4,3] and [5,6,4]?",
    "history": [
      {
        "role": "user",
        "content": "Can you check my code?"
      },
      {
        "role": "assistant",
        "content": "Your code is returning a scalar instead of a linked list!"
      }
    ],
    "problemId": "672461ab711b4650cab3ad31",
    "problemTitle": "2. Add Two Numbers",
    "problemDescription": "You are given two non-empty linked lists...",
    "currentCode": "def addTwoNumbers(l1, l2):\n    return l1.val + l2.val",
    "language": "python"
  }
  ```
  Response:
  ```json
  {
    "status": "success",
    "reply": "Are you serious right now, Dhrubaraj? You're returning an integer instead of a linked list..."
  }
  ```

#### Admin-Only (Requires Admin Login)
All problem creation and modification endpoints require both `userAuth` and `adminAuth`.

- POST /problem/create
  Creates a new coding problem with test cases, starter templates, and reference solutions (must pass all test cases on OnlineCompiler before saving).
  Body:
  ```json
  {
    "title": "Two Sum",
    "description": "Given an array of integers nums and an integer target...",
    "difficulty": "easy",
    "tags": ["array", "hash-table"],
    "visibleTestCases": [
      {
        "input": "4 9\n2 7 11 15",
        "output": "0 1\n",
        "explanation": "nums[0] + nums[1] == 2 + 7 == 9, so the indices are 0 1."
      }
    ],
    "hiddenTestCases": [
      {
        "input": "3 6\n3 2 4",
        "output": "1 2\n"
      }
    ],
    "startCode": [
      {
        "language": "python",
        "initialCode": "import sys\n# starter code\n"
      },
      {
        "language": "cpp",
        "initialCode": "#include <iostream>\nusing namespace std;\n// starter code\n"
      }
    ],
    "referenceSolution": [
      {
        "language": "python",
        "completeCode": "import sys\n# complete working code\n"
      },
      {
        "language": "cpp",
        "completeCode": "#include <iostream>\nusing namespace std;\n// complete working code\n"
      }
    ]
  }
  ```

- PATCH /problem/update/:id (or `PUT /problem/update/:id`)
  Updates existing problem details.

- DELETE /problem/delete/:id
  Deletes a problem by ID.

---

### 5. Video Solution Endpoints (videoCreator.js)

#### Protected (Requires User Login)
- GET /video/problem/:problemId (or `/video/:problemId`)
  Fetches the single solution video available for a coding problem.
  Header: `Cookie: token=...` or `Authorization: Bearer <token>`
  Response:
  ```json
  {
    "message": "Video fetched successfully.",
    "problem": {
      "id": "672461ab711b4650cab3ad31",
      "title": "Two Sum",
      "difficulty": "easy"
    },
    "video": {
      "_id": "6734c2...",
      "problemId": "672461ab711b4650cab3ad31",
      "videoUrl": "https://res.cloudinary.com/dt4k62cry/video/upload/v1/algomentor/videos/problem_672461ab_1731916800.mp4",
      "thumbnailUrl": "https://res.cloudinary.com/dt4k62cry/video/upload/c_fill,h_450,w_800/so_auto/problem_672461ab_1731916800.jpg",
      "publicId": "problem_672461ab_1731916800",
      "duration": 345.5,
      "format": "mp4",
      "userId": {
        "firstName": "Admin",
        "lastName": "User",
        "emailId": "admin@example.com"
      }
    }
  }
  ```

#### Admin-Only (Requires Admin Login)
- POST /video/create (or `/video/create-signature`)
  Generates a secure Cloudinary digital signature and upload parameters for direct client-to-cloud video uploading.
  Protected by: `userAuth` + `adminAuth` middlewares.
  Header: `Cookie: token=...` or `Authorization: Bearer <token>`
  Body (optional):
  ```json
  {
    "problemId": "672461ab711b4650cab3ad31"
  }
  ```
  Response:
  ```json
  {
    "message": "Upload signature generated successfully.",
    "signature": "927d031cec8441c09d5844b85bcaaefda6be70ba",
    "timestamp": 1731916800,
    "folder": "algomentor/videos",
    "publicId": "problem_672461ab711b4650cab3ad31_1731916800",
    "cloudName": "dt4k62cry",
    "apiKey": "684288761461862",
    "uploadUrl": "https://api.cloudinary.com/v1_1/dt4k62cry/video/upload"
  }
  ```

- POST /video/save
  Verifies problem existence, ensures only one solution video per problem, generates a video thumbnail on the go using Cloudinary transformations, and stores video metadata in MongoDB.
  Protected by: `userAuth` + `adminAuth` middlewares.
  Header: `Cookie: token=...` or `Authorization: Bearer <token>`
  Body:
  ```json
  {
    "problemId": "672461ab711b4650cab3ad31",
    "videoUrl": "https://res.cloudinary.com/dt4k62cry/video/upload/v1/algomentor/videos/problem_672461ab_1731916800.mp4",
    "publicId": "problem_672461ab711b4650cab3ad31_1731916800",
    "duration": 345.5,
    "format": "mp4",
    "bytes": 15420394
  }
  ```
  Response:
  ```json
  {
    "message": "Solution video metadata saved successfully.",
    "video": {
      "_id": "6734c2...",
      "problemId": "672461ab711b4650cab3ad31",
      "videoUrl": "https://res.cloudinary.com/dt4k62cry/video/upload/...",
      "thumbnailUrl": "https://res.cloudinary.com/dt4k62cry/video/upload/c_fill,h_450,w_800/so_auto/problem_672461ab711b4650cab3ad31_1731916800.jpg",
      "publicId": "problem_672461ab711b4650cab3ad31_1731916800"
    }
  }
  ```

- DELETE /video/delete/:id (or `DELETE /video/:id`)
  Permanently deletes the video asset from Cloudinary using the `destroy` command and purges the record from MongoDB. Accepts either `videoId` or `problemId`.
  Protected by: `userAuth` + `adminAuth` middlewares.
  Header: `Cookie: token=...` or `Authorization: Bearer <token>`
  Response:
  ```json
  {
    "message": "Video deleted successfully from Cloudinary and database.",
    "deletedVideoId": "6734c2...",
    "problemId": "672461ab711b4650cab3ad31",
    "cloudinaryResult": {
      "result": "ok"
    }
  }
  ```
