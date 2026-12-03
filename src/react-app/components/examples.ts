/** Saved analyses (also shown in the README). Opening one loads it from D1 and doesn't re-run anything. */
export const EXAMPLES = [
  {
    label: "LINGsCARS",
    host: "lingscars.com",
    note: "Loud car-leasing site. Clear offer and real reviews, buried under clutter.",
    id: "14ed2bc6-6fa6-48b8-a00a-d689ba94caa7",
    score: 59,
    thumb: "/media/thumb-lingscars.webp",
    mode: "Browser + vision",
  },
  {
    label: "Shopify free trial",
    host: "shopify.com/free-trial",
    note: "Focused SaaS sign-up. One form, few exits, almost no proof near it.",
    id: "d1fa376a-6d8c-4066-8609-d72c8d366e2f",
    score: 62,
    thumb: "/media/thumb-shopify.webp",
    mode: "Browser + vision",
  },
  {
    label: "Bugareka",
    host: "bugareka.netlify.app",
    note: "Gym-management SaaS. Clean first screen and a clear demo CTA; proof is the gap.",
    id: "687c23bf-535e-49af-950a-bb58910fc200",
    score: 62,
    thumb: "/media/thumb-bugareka.webp",
    mode: "Browser + vision",
  },
] as const;

export const REPO_URL = "https://github.com/Fakur19/ai-landing-page-analyzer";
