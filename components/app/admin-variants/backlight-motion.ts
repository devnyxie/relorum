export const breathe = (seconds: number, delay = 0) => ({
  duration: seconds,
  delay,
  repeat: Infinity,
  repeatType: "mirror" as const,
  ease: "easeInOut" as const,
});
