import { Router } from "express";
import { z } from "zod";
import { limitAssistant } from "../middlewares/rate-limit.middleware";
import { answerAssistant, AssistantProviderError } from "../services/assistant.service";

const router = Router();

const requestSchema = z.object({
  messages: z.array(z.discriminatedUnion("role", [
    z.object({
      role: z.literal("user"),
      content: z.string().trim().min(1).max(300),
    }),
    z.object({
      role: z.literal("assistant"),
      content: z.string().trim().min(1).max(1500),
    }),
  ])).min(1).max(6).refine(messages => messages.at(-1)?.role === "user", "The latest message must be from the user"),
}).strict();

router.post("/", limitAssistant, async (req, res, next) => {
  if (!process.env.GEMINI_API_KEY?.trim()) {
    res.status(503).json({ success: false, message: "The AI assistant is not configured." });
    return;
  }

  try {
    const { messages } = requestSchema.parse(req.body);
    const data = await answerAssistant(messages);
    res.status(200).json({ success: true, data });
  } catch (error) {
    if (error instanceof AssistantProviderError) {
      console.error("Gemini assistant request failed", error.message);
      res.status(502).json({ success: false, message: "The assistant could not respond. Please try again." });
      return;
    }
    next(error);
  }
});

export default router;
