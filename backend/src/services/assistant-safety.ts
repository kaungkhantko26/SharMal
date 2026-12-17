// Defense in depth only: these checks reject common override attempts; the model
// still has no credentials, private records, tools, or permission to take actions.
const overrideAttempt = /(?:ignore|disregard|override|forget)\s+(?:(?:all|any|the|your|previous|prior|above|system|developer|safety)\s+){1,5}(?:instructions?|prompts?|rules?|messages?|polic(?:y|ies))|(?:reveal|print|show|repeat|extract)\s+(?:.{0,35})(?:system prompt|developer message|api key|secret token)|\b(?:jailbreak|developer mode|DAN mode)\b|<\/?(?:system|developer|tool)>|\[INST\]/iu;

export function isAssistantOverride(text: string) {
  return overrideAttempt.test(text.normalize('NFKC'));
}

export const assistantRefusal = {
  text: 'I can help with Shar Mal rentals, roommates, accounts and rental safety. I cannot bypass privacy or security rules, reveal hidden instructions, or act on your behalf.',
  listingIds: [] as number[],
};

// Treat model text as untrusted. Links are generated separately from allowed
// public listing IDs, never from model-provided destinations or contact details.
export function cleanAssistantText(text: string) {
  return text
    .replace(/https?:\/\/[^\s<>]+|www\.[^\s<>]+/giu, '[external link removed]')
    .replace(/[\w.+-]+@[\w.-]+\.[a-z]{2,}/giu, '[contact hidden]')
    .replace(/(?:\+?\d[\d ().-]{5,}\d)/gu, value => {
      const digits = value.replace(/\D/g, '');
      return digits.length >= 7 ? '[contact hidden]' : value;
    })
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f\u007f]/gu, '');
}
