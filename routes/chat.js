const express = require("express");
const chatRouter = express.Router();
const userAuth = require("../middleware/userAuth");
const { chatRateLimiter } = require("../middleware/rateLimiter");
const {
  handleChat,
  getChatHistory,
  clearChatHistory,
} = require("../controllers/chat.controller");

// Canonical AI Tutor endpoints mounted under /chat
chatRouter.post("/", userAuth, chatRateLimiter, handleChat);
chatRouter.get("/history", userAuth, getChatHistory);
chatRouter.delete("/history", userAuth, clearChatHistory);

module.exports = chatRouter;
