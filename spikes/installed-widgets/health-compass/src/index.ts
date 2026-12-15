import type { WidgetContext } from 'berberine:widget'
import { z } from 'zod'

const SLUG = 'health-compass'
export const CATALOG = 'health-compass@1'
const CURRENT_SCHEMA_VERSION = 5

const TRACKS = ['modern', 'eastern', 'somatic'] as const
type Track = (typeof TRACKS)[number]

const EPISTEMIC_TAGS = ['verified', 'reported', 'reading'] as const
type EpistemicTag = (typeof EPISTEMIC_TAGS)[number]

const DIAG_STAGES = ['gate0', 'tier1', 'tier2'] as const
type DiagStage = (typeof DIAG_STAGES)[number]

const DIAG_STATUSES = ['planned', 'already_done', 'conditional', 'skipped'] as const
type DiagStatus = (typeof DIAG_STATUSES)[number]

const EXP_STATUSES = ['not_started', 'active', 'supported', 'falsified'] as const
type ExpStatus = (typeof EXP_STATUSES)[number]

const PROVIDERS = ['gemini', 'claude', 'codex', 'grok', 'human'] as const
type Provider = (typeof PROVIDERS)[number]

const SEVERITIES = ['blocker', 'major', 'minor', 'note'] as const
type Severity = (typeof SEVERITIES)[number]

interface Hypothesis {
  id: string
  title: string
  track: Track
  tag: EpistemicTag
  confidence: string
  layers: string
  evidenceFor: string
  evidenceAgainst: string
  falsifier: string
  consensus: string
}

interface DiagnosticItem {
  id: string
  stage: DiagStage
  name: string
  costInr: number
  status: DiagStatus
  outsideCap?: boolean
  source: string
  checkedDate: string
  falsifies: string
  preAnalyticalRule: string
  tag: EpistemicTag
}

interface LifestyleItem {
  id: string
  name: string
  costInr: number
  enabled: boolean
  priceType: 'verified_portal' | 'clinic_or_retail_est'
  source: string
  checkedDate: string
  purposeAndSafetyGate: string
}

interface ExperimentItem {
  id: string
  code: string
  weeks: string
  title: string
  costLabel: string
  singleVariable: string
  tests: string
  falsifier: string
  status: ExpStatus
  note?: string
  updatedAt?: string
}

interface QuestionItem {
  id: string
  from: Provider
  category: string
  prompt: string
  whyItMatters: string
  answer: string
  answeredAt?: string
}

interface ReviewItem {
  id: number
  from: string
  target: string
  severity: Severity
  note: string
  at: string
}

interface ProtocolStep {
  id: string
  daysLabel: string
  title: string
  costLabel: string
  details: string
  done: boolean
}

interface DailyCheckIn {
  date: string
  wakingWeightKg?: number
  wakingDiscomfort?: number
  bedtimeTightness?: number
  burping?: number
  stoolNote?: string
  gasDropPts?: number
  dinnerTime?: string
  coffeeCount?: number
  gumMg?: number
  gym?: boolean
  chocolate?: boolean
  alcoholOrCannabis?: boolean
  note?: string
  loggedAt: string
}

interface State {
  schemaVersion?: number
  ready: boolean
  hypotheses: Hypothesis[]
  diagnostics: DiagnosticItem[]
  lifestyle: LifestyleItem[]
  experiments: ExperimentItem[]
  questions: QuestionItem[]
  reviews: ReviewItem[]
  protocolSteps?: ProtocolStep[]
  checkIns?: DailyCheckIn[]
  nextQuestionNum: number
  nextReviewId: number
  diagnosticPlannedTotal: number
  diagnosticConditionalTotal: number
  consultsPlannedTotal?: number
  lifestylePlannedTotal: number
  answeredCount: number
  totalQuestions: number
  protocolDoneCount?: number
  protocolTotalSteps?: number
  checkInCount?: number
  chipLabel: string
  updatedAt: string
}

const toggleDiagnosticArgs = z.object({
  id: z.string().min(1),
  status: z.enum(DIAG_STATUSES),
})

const toggleLifestyleArgs = z.object({
  id: z.string().min(1),
  enabled: z.boolean(),
})

const setExperimentStatusArgs = z.object({
  id: z.string().min(1),
  status: z.enum(EXP_STATUSES),
  note: z.string().max(400).optional(),
})

const answerQuestionArgs = z.object({
  id: z.string().min(1),
  answer: z.string().max(2000),
  expectedAnswer: z.string().max(2000).optional(),
})

const addQuestionArgs = z.object({
  id: z.string().trim().min(1).max(60).optional(),
  from: z.enum(PROVIDERS),
  category: z.string().trim().min(1).max(40),
  prompt: z.string().trim().min(5).max(600),
  whyItMatters: z.string().trim().min(3).max(300),
})

const addReviewArgs = z.object({
  from: z.string().trim().min(1).max(60),
  target: z.string().trim().min(1).max(80),
  severity: z.enum(SEVERITIES),
  note: z.string().trim().min(5).max(1200),
})

const upsertHypothesisArgs = z.object({
  id: z.string().trim().min(1).max(40),
  title: z.string().trim().min(2).max(140),
  track: z.enum(TRACKS),
  tag: z.enum(EPISTEMIC_TAGS),
  confidence: z.string().trim().min(2).max(60),
  layers: z.string().trim().min(2).max(120),
  evidenceFor: z.string().trim().min(2).max(900),
  evidenceAgainst: z.string().trim().min(2).max(900),
  falsifier: z.string().trim().min(2).max(500),
  consensus: z.string().trim().min(2).max(400),
})

const toggleProtocolStepArgs = z.object({
  id: z.string().min(1),
  done: z.boolean(),
})

const logCheckInArgs = z.object({
  date: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  wakingWeightKg: z.number().min(30).max(200).nullable().optional(),
  wakingDiscomfort: z.number().min(0).max(10).nullable().optional(),
  bedtimeTightness: z.number().min(0).max(10).nullable().optional(),
  burping: z.number().min(0).max(10).nullable().optional(),
  stoolNote: z.string().max(240).nullable().optional(),
  gasDropPts: z.number().min(-10).max(10).nullable().optional(),
  dinnerTime: z.string().max(40).nullable().optional(),
  coffeeCount: z.number().min(0).max(15).nullable().optional(),
  gumMg: z.number().min(0).max(60).nullable().optional(),
  gym: z.boolean().nullable().optional(),
  chocolate: z.boolean().nullable().optional(),
  alcoholOrCannabis: z.boolean().nullable().optional(),
  note: z.string().max(400).nullable().optional(),
  expectedLoggedAt: z.string().nullable().optional(),
})

const REV4_TIME = '2026-12-14T02:05:01Z'

const V4_HYPOTHESES: Hypothesis[] = [
  {
    "id": "H10",
    "title": "What makes a full breath difficult?",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Priority assessment",
    "evidenceFor": "You describe pressure inside the left rib margin, sometimes worse on a deep breath, and a separate spot on the left lower back ribs. The location alone cannot identify an organ.",
    "evidenceAgainst": "You report ordinary cardio has little effect. A wearable VO₂ estimate and an earlier normal resting ECG cannot exclude heart or lung causes. July urine also had 15.4 red cells per field. The June CT noted mild liver enlargement. Both deserve separate review.",
    "falsifier": "Call 112 in India for severe breathing difficulty, new or worsening chest pressure, spreading chest pain or fainting. Seek same-day care if breathing is worse than usual. Even at baseline, arrange a prompt in-person heart, lung and rib exam. Avoid breath holds and forceful abdominal practices pending assessment.",
    "consensus": "NHS · Breathlessness and emergency signs"
  },
  {
    "id": "H8",
    "title": "Does easing effort change the pressure?",
    "track": "eastern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Traditional description",
    "evidenceFor": "Charaka’s description of vāta-type grahaṇī includes flank discomfort and variable stools. Separately, in some sits you found the sensation easier to live with when you stopped fighting it.",
    "evidenceAgainst": "The text describes relief on eating. That matched October but conflicted with late November. This resemblance cannot identify a mechanism. The biggest episodes of relief had other influences, so they cannot establish an emotional cause.",
    "falsifier": "Bring both meal histories to a qualified vaidya alongside medical review. If an ordinary, comfortable sit feels easier, distinguish less pressure from less distress. Less distress with unchanged pressure suggests a way to cope while leaving the physical question open.",
    "consensus": "Charaka · Chikitsa 15.59–64 (traditional description)"
  },
  {
    "id": "H3a",
    "title": "Which kind of relief lasts?",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Belching",
    "evidenceFor": "Sitting upright until gas passes or having a bowel movement has eased the pressure. You also describe frequent burping and constipation. Air in a burp can come from the stomach or enter and leave the food pipe without reaching the stomach.",
    "evidenceAgainst": "Burping alone cannot distinguish these patterns. On 22 August you reported better stools on rifaximin but unchanged tightness. The response cannot establish bacterial overgrowth.",
    "falsifier": "Tell your clinician whether a burp, passing wind, a bowel movement or changing position alone gives lasting relief. Little change after gas passes would weaken that explanation. If burping dominates, ask whether the pattern suggests supragastric belching, which can respond to speech therapy.",
    "consensus": "AGA · Belching, bloating and constipation"
  },
  {
    "id": "H6",
    "title": "What explains the greasy stools?",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Digestion",
    "evidenceFor": "A clinician named pancreatic insufficiency in August. You recall low stool elastase. Coeliac disease can also affect absorption and sometimes pancreatic function. Symptoms alone cannot separate them.",
    "evidenceAgainst": "Gas can make stool float, and watery samples can dilute elastase. You confirmed a single CT on 9 June. The report describes no focal pancreatic lesion or duct widening. Enzyme function needs separate assessment.",
    "falsifier": "GI can review the original elastase value and sample. On semi-solid or solid stool, below 100 µg/g supports insufficiency, 100–200 is uncertain and above 200 weakens it. You recall coeliac testing without a clear concern. Review the written tTG-IgA, total IgA and gluten intake before repeating.",
    "consensus": "AGA · Pancreatic insufficiency"
  },
  {
    "id": "H9",
    "title": "Weight, skin around the nails and mood",
    "track": "somatic",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Other concerns",
    "evidenceFor": "You report 69 kg now and around 67–68 kg previously, dry lifting skin around the nails, and low mood. You have noticed the skin recurring after some outings.",
    "evidenceAgainst": "There is no measured weight trend or reported unintended loss. A few days of skin changes cannot identify a nutrient deficiency. July’s low vitamin D and borderline B12 deserve review on their own.",
    "falsifier": "Show the skin to your clinician. Seek prompt care for increasing pain, redness, heat or swelling, or for unintended weight loss. Mention how mood affects your day, especially if it persists for two weeks or is hard to cope with sooner.",
    "consensus": "NHS · Skin around the nails"
  },
  {
    "id": "H-timing",
    "title": "Does the delayed pressure recur?",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Your timing hypothesis",
    "evidenceFor": "You report regular cannabis use around 2019–24, then rarer use near symptom onset. In the brief you felt a little better two days after the 11 December episode. You have also described pressure returning days later.",
    "evidenceAgainst": "That episode cannot separate the exposures. Symptoms also persisted for months without either. Withdrawal research mainly concerns regular or heavy use. It cannot establish a genetic shortage of your own cannabinoids or a months-long recovery mechanism.",
    "falsifier": "For a rebound, pressure would have to exceed its level before the episode. Returning to your usual level or having similar flares without recent use would weaken that idea. Without a baseline, leave it open. No deliberate exposure or genetic test is needed.",
    "consensus": "Connor et al. · Cannabis withdrawal review"
  },
  {
    "id": "H11",
    "title": "Gut sensation and bowel function",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Constipation and pressure",
    "evidenceFor": "Wind or a bowel movement can ease pressure. Constipation can contribute to bloating.",
    "evidenceAgainst": "Normal blood markers and imaging cannot establish functional dyspepsia. Tightness persisted when stools improved.",
    "falsifier": "Tell GI if pressure persists after bowel symptoms improve. This may point to two contributors.",
    "consensus": "AGA · Belching and bloating, PMID 37452811"
  },
  {
    "id": "H2",
    "title": "Bacterial overgrowth or slow transit",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Bowel symptoms",
    "evidenceFor": "Rifaximin initially helped and you report berberine helped most.",
    "evidenceAgainst": "The symptom that improved on berberine is unspecified. Neither response identifies bacterial overgrowth.",
    "falsifier": "Ask GI whether breath testing would change care after reviewing the bowel pattern.",
    "consensus": "AGA · Belching and bloating, PMID 37452811"
  },
  {
    "id": "H3b",
    "title": "Meal-related fullness or reflux",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Upper gut",
    "evidenceFor": "Meals have at times changed upper discomfort.",
    "evidenceAgainst": "In October you felt better after eating. In November meals sometimes made you feel heavier.",
    "falsifier": "Mention any spontaneous heartburn, regurgitation or early fullness. An inconsistent pattern weakens a meal-only explanation.",
    "consensus": "Health timeline · October and November"
  },
  {
    "id": "H1",
    "title": "What did the coeliac tests show?",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Absorption",
    "evidenceFor": "You recall having coeliac blood testing without a conclusive concern.",
    "evidenceAgainst": "The numbers, total IgA and gluten intake at testing are unverified.",
    "falsifier": "GI can review the written report before choosing repeat tests. An adequate negative screen weakens this explanation.",
    "consensus": "NICE NG20 · Coeliac disease"
  },
  {
    "id": "H4",
    "title": "Chest wall or rib discomfort",
    "track": "somatic",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Rib margin",
    "evidenceFor": "You describe pressure at the left rib margin, sometimes worse on a deep breath.",
    "evidenceAgainst": "Gas or bowel relief leaves other explanations open. The location cannot identify an organ.",
    "falsifier": "Tell the clinician if ordinary movement changes the sensation. A clinician can examine the chest wall.",
    "consensus": "Health timeline · October"
  },
  {
    "id": "H5",
    "title": "An upper digestive cause of discomfort",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Upper abdomen",
    "evidenceFor": "Recurring upper abdominal discomfort is a reason to ask whether H. pylori testing would guide care.",
    "evidenceAgainst": "Burping alone is nonspecific. Some medicines can cause false negative tests.",
    "falsifier": "GI can select and interpret an appropriate stool antigen or breath test.",
    "consensus": "ARUP Consult · Helicobacter pylori"
  },
  {
    "id": "H7",
    "title": "Would Giardia testing change care?",
    "track": "modern",
    "tag": "reading",
    "confidence": "Open question",
    "layers": "Bowel symptoms",
    "evidenceFor": "Greasy stool and gas can occur with Giardia.",
    "evidenceAgainst": "Baseline constipation and long-standing rib pressure have other possible causes. No exposure or positive result is documented.",
    "falsifier": "Review symptoms and exposure with GI. A single negative sample can miss infection.",
    "consensus": "CDC · Clinical testing for Giardia"
  }
]

const V4_DIAGNOSTICS: DiagnosticItem[] = [
  {
    "id": "d-gp",
    "stage": "tier1",
    "name": "In-person physician exam",
    "costInr": 1250,
    "status": "planned",
    "outsideCap": true,
    "source": "Outside the diagnostic cap. Practo lists Gurugram visits at ₹1,250 among other fees. Confirm the clinic total.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "The tightness affects breathing and daily activity. Cardio generally has little effect, but a wearable estimate and past normal ECG cannot settle the cause.",
    "preAnalyticalRule": "Arrange a visit in the next few days if symptoms are stable. New severe breathlessness or chest pressure needs emergency care. Describe any change with exertion, meals, touch or movement. Ask for heart, lung, rib and abdominal exams, oxygen level, pulse, blood pressure and weight. Show the skin around your nails and mention mood. If a chest X-ray, breathing test or cardiac review is needed, prioritise it over optional gut tests.",
    "tag": "reported"
  },
  {
    "id": "d-gi",
    "stage": "tier1",
    "name": "Gastroenterology review of digestion",
    "costInr": 1500,
    "status": "planned",
    "outsideCap": true,
    "source": "Outside the diagnostic cap. Practo lists Gurugram fees around ₹1,100–₹2,000. Ask whether image review is included.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "The single CT on 9 June showed no focal pancreatic lesion or duct widening and described mild liver enlargement.",
    "preAnalyticalRule": "Arrange review ahead of the annual visit. Bring the June report, August consult note and original stool elastase if available. CT evaluates structure. Ask how to assess enzyme function, weight, nutrition, July vitamin D and B12, and discuss belching and constipation separately.",
    "tag": "reported"
  },
  {
    "id": "d-gate0",
    "stage": "gate0",
    "name": "Find the original reports",
    "costInr": 0,
    "status": "planned",
    "outsideCap": false,
    "source": "Allow ₹0 for digital copies. Check for retrieval or imaging fees first.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "The May note lists orders. You recall coeliac and elastase testing. Written results could save a repeat.",
    "preAnalyticalRule": "Bring the one CT report from 9 June and July labs. Look for the August consult note, stool elastase value and units, coeliac blood results and any duodenal biopsy. Bring the ECG and current medicines, herbs and supplements. Attend even if those records are missing.",
    "tag": "reported"
  },
  {
    "id": "d-urine",
    "stage": "tier1",
    "name": "Review July’s urine result and repeat microscopy",
    "costInr": 180,
    "status": "planned",
    "outsideCap": false,
    "source": "Dr Lal PathLabs lists routine urine chemistry and microscopy at ₹180 in Gurugram. Specialist procedures would cost extra.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "July’s urine count of 15.40 red cells per high-power field deserves its own follow-up. It does not tell us what caused the rib tightness.",
    "preAnalyticalRule": "Discuss urology referral now. For a repeat, ask for a clean-catch midstream sample away from strenuous exercise, with a red-cell count and protein check. Review both results, kidney function and risk factors even if the repeat is clear. Under American urology guidance, even one valid count of 11–25 can warrant a bladder exam by camera and kidney ultrasound. You declined ultrasound in October. That choice remains yours.",
    "tag": "reported"
  },
  {
    "id": "d-ferritin",
    "stage": "tier2",
    "name": "Serum ferritin",
    "costInr": 300,
    "status": "skipped",
    "outsideCap": false,
    "source": "Local planning estimate. Confirm the price before booking.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "Clinician-guided option.",
    "preAnalyticalRule": "If clinician suspects low iron stores. Skin changes alone cannot identify iron deficiency.",
    "tag": "reported"
  },
  {
    "id": "d-fatstain",
    "stage": "tier2",
    "name": "Stool fat stain",
    "costInr": 590,
    "status": "skipped",
    "outsideCap": false,
    "source": "Local planning estimate. Confirm the price before booking.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "Clinician-guided option.",
    "preAnalyticalRule": "A negative result cannot exclude enzyme insufficiency. GI can request elastase independently.",
    "tag": "reported"
  },
  {
    "id": "d-stoolre",
    "stage": "tier2",
    "name": "Stool microscopy",
    "costInr": 130,
    "status": "skipped",
    "outsideCap": false,
    "source": "Local planning estimate. Confirm the price before booking.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "Clinician-guided option.",
    "preAnalyticalRule": "If GI suspects infection. Follow the laboratory’s collection instructions.",
    "tag": "reported"
  },
  {
    "id": "d-giardia",
    "stage": "tier2",
    "name": "Giardia stool antigen",
    "costInr": 620,
    "status": "skipped",
    "outsideCap": false,
    "source": "Local planning estimate. Confirm the price before booking.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "Clinician-guided option.",
    "preAnalyticalRule": "Optional if GI suspects infection from symptoms and exposure. One negative sample can miss Giardia.",
    "tag": "reported"
  },
  {
    "id": "d-hpylori",
    "stage": "tier2",
    "name": "H. pylori stool antigen",
    "costInr": 1580,
    "status": "skipped",
    "outsideCap": false,
    "source": "Local planning estimate. Confirm the price before booking.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "Clinician-guided option.",
    "preAnalyticalRule": "If GI suspects infection. Discuss bismuth, antibiotics, acid suppressants and other products with clinician and lab. Keep prescribed medicines unchanged unless advised.",
    "tag": "reported"
  },
  {
    "id": "d-coeliac",
    "stage": "tier2",
    "name": "Coeliac screen with tTG-IgA and total IgA",
    "costInr": 1180,
    "status": "conditional",
    "outsideCap": false,
    "source": "Dr Lal PathLabs lists both tests together in Gurugram at ₹1,180 on offer, ₹1,520 before discount. Confirm the price and both components.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "You recall completing coeliac blood tests. Review the numbers and total IgA before considering a repeat.",
    "preAnalyticalRule": "Only if previous results are missing or inadequate and the clinician agrees. Continue your usual gluten intake through evaluation. If you have already reduced gluten, discuss it first. Low IgA may require IgG-based testing. A positive result or ongoing suspicion despite a negative result calls for specialist review, often with a duodenal biopsy. Wait for a diagnostic plan before changing diet.",
    "tag": "reported"
  },
  {
    "id": "d-elastase",
    "stage": "tier2",
    "name": "Stool elastase only if it changes care",
    "costInr": 4320,
    "status": "conditional",
    "outsideCap": false,
    "source": "Gurugram listings show ₹4,320 at Tata 1mg and ₹5,320 at Dr Lal PathLabs. Check the final quote against the remaining budget.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "The reported low value and original stool consistency are unknown. Watery stool can give a falsely low reading.",
    "preAnalyticalRule": "Ask the specialist whether a repeat adds value if the original is missing, borderline or from a watery sample. Use solid or semi-solid stool. Below 100 µg/g supports pancreatic enzyme insufficiency. 100–200 is inconclusive. Above 200 makes it less likely. Have the specialist interpret it alongside symptoms and nutrition. Response to an enzyme trial cannot confirm the diagnosis.",
    "tag": "reported"
  },
  {
    "id": "d-lipase",
    "stage": "tier2",
    "name": "Lipase if clinically indicated",
    "costInr": 620,
    "status": "skipped",
    "outsideCap": false,
    "source": "Local planning estimate. Confirm the price before booking.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "Clinician-guided option.",
    "preAnalyticalRule": "Persistent or severe upper abdominal pain needs urgent clinical assessment. A single result cannot settle the cause.",
    "tag": "reported"
  },
  {
    "id": "d-upcr",
    "stage": "tier2",
    "name": "Urine protein to creatinine ratio",
    "costInr": 490,
    "status": "skipped",
    "outsideCap": false,
    "source": "Local planning estimate. Confirm the price before booking.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "Clinician-guided option.",
    "preAnalyticalRule": "If clinically indicated, checks protein loss. The July urine result merits separate review even if repeat microscopy clears.",
    "tag": "reported"
  },
  {
    "id": "d-calprotectin",
    "stage": "tier2",
    "name": "Faecal calprotectin",
    "costInr": 3150,
    "status": "skipped",
    "outsideCap": false,
    "source": "Local planning estimate. Confirm the price before booking.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "Clinician-guided option.",
    "preAnalyticalRule": "Optional if GI suspects inflammation. Normal blood tests do not exclude bowel disease.",
    "tag": "reported"
  },
  {
    "id": "d-sibo",
    "stage": "tier2",
    "name": "Hydrogen and methane breath test",
    "costInr": 3500,
    "status": "skipped",
    "outsideCap": false,
    "source": "Local planning estimate. Confirm the price before booking.",
    "checkedDate": "14 Dec 2026",
    "falsifies": "Clinician-guided option.",
    "preAnalyticalRule": "Optional if GI considers the result likely to change care. Follow lab-specific preparation.",
    "tag": "reported"
  }
]

const V4_LIFESTYLE: LifestyleItem[] = [
  {
    "id": "l-vaidya",
    "name": "Registered vaidya consultation",
    "costInr": 1000,
    "enabled": false,
    "priceType": "clinic_or_retail_est",
    "source": "Planning allowance. Confirm before spending.",
    "checkedDate": "14 Dec 2026",
    "purposeAndSafetyGate": "Discuss one change in routine alongside medical care. Bring the written findings and earlier corrections."
  },
  {
    "id": "l-reserve",
    "name": "Speech therapy if referred",
    "costInr": 2000,
    "enabled": false,
    "priceType": "clinic_or_retail_est",
    "source": "Planning allowance. Confirm before spending.",
    "checkedDate": "14 Dec 2026",
    "purposeAndSafetyGate": "If GI suspects supragastric belching, ask about a therapist experienced in treating it. Allowance covers one visit."
  },
  {
    "id": "l-followup",
    "name": "Follow-up consultation if useful",
    "costInr": 800,
    "enabled": false,
    "priceType": "clinic_or_retail_est",
    "source": "Planning allowance. Confirm before spending.",
    "checkedDate": "14 Dec 2026",
    "purposeAndSafetyGate": "Agree on a specific comfort goal first."
  },
  {
    "id": "l-oils",
    "name": "Comfortable supported sitting",
    "costInr": 0,
    "enabled": false,
    "priceType": "clinic_or_retail_est",
    "source": "Planning allowance. Confirm before spending.",
    "checkedDate": "14 Dec 2026",
    "purposeAndSafetyGate": "Only if comfortable. Breathe naturally and stop if symptoms rise."
  },
  {
    "id": "l-vitd",
    "name": "Vitamin D discussion",
    "costInr": 0,
    "enabled": false,
    "priceType": "clinic_or_retail_est",
    "source": "Planning allowance. Confirm before spending.",
    "checkedDate": "14 Dec 2026",
    "purposeAndSafetyGate": "Bring the July vitamin D and B12 results and current supplements. The clinician decides whether and how to treat."
  },
  {
    "id": "l-skin",
    "name": "Plain skin moisturiser",
    "costInr": 350,
    "enabled": false,
    "priceType": "clinic_or_retail_est",
    "source": "Planning allowance. Confirm before spending.",
    "checkedDate": "14 Dec 2026",
    "purposeAndSafetyGate": "Show dry lifting skin to the clinician. Use an existing moisturiser if suitable."
  },
  {
    "id": "l-kitchen",
    "name": "Familiar meals",
    "costInr": 0,
    "enabled": false,
    "priceType": "clinic_or_retail_est",
    "source": "Planning allowance. Confirm before spending.",
    "checkedDate": "14 Dec 2026",
    "purposeAndSafetyGate": "Keep food familiar while reviewing the results. Discuss gluten intake with GI before any changes."
  },
  {
    "id": "l-ball",
    "name": "Comfortable posture",
    "costInr": 0,
    "enabled": false,
    "priceType": "clinic_or_retail_est",
    "source": "Planning allowance. Confirm before spending.",
    "checkedDate": "14 Dec 2026",
    "purposeAndSafetyGate": "Leave breath holds and forceful abdominal practices on hold pending examination."
  },
  {
    "id": "l-buffer",
    "name": "Allowance for transport or fee changes",
    "costInr": 500,
    "enabled": false,
    "priceType": "clinic_or_retail_est",
    "source": "Planning allowance. Confirm before spending.",
    "checkedDate": "14 Dec 2026",
    "purposeAndSafetyGate": "Check costs before booking. Default lifestyle spending for the ten days is ₹0."
  }
]

const V4_EXPERIMENTS: ExperimentItem[] = [
  {
    "id": "exp-1",
    "code": "E1",
    "weeks": "Optional after Day 10",
    "title": "Usual meal pace",
    "costLabel": "₹0",
    "singleVariable": "If you tend to rush, consider a comfortable slower pace at one familiar meal.",
    "tests": "Did burping ease? How long did any change last?",
    "falsifier": "An absent or inconsistent change leaves the explanation open. Discuss the result with your clinician.",
    "status": "not_started"
  },
  {
    "id": "exp-2",
    "code": "E2",
    "weeks": "Optional after Day 10",
    "title": "Ordinary meal context",
    "costLabel": "₹0",
    "singleVariable": "If useful, note how an ordinary meal feels without changing it.",
    "tests": "Did fullness and rib pressure move together?",
    "falsifier": "An absent or inconsistent change leaves the explanation open. Discuss the result with your clinician.",
    "status": "not_started"
  },
  {
    "id": "exp-3",
    "code": "E3",
    "weeks": "Optional after Day 10",
    "title": "Usual sleep timing",
    "costLabel": "₹0",
    "singleVariable": "Note sleep and waking comfort if this is already part of your journal.",
    "tests": "Does a morning change recur across different nights?",
    "falsifier": "An absent or inconsistent change leaves the explanation open. Discuss the result with your clinician.",
    "status": "not_started"
  }
]

const V4_PROTOCOL_STEPS: ProtocolStep[] = [
  {
    "id": "p-day1",
    "daysLabel": "Day 1 · 14 Dec",
    "title": "Arrange assessment now",
    "costLabel": "Consults separate",
    "details": "Call 112 for severe breathing difficulty, new or worsening chest pressure, spreading chest pain or fainting. Worsening breathlessness needs same-day care. Even at baseline, arrange prompt physician and GI visits. Go with available records.",
    "done": false
  },
  {
    "id": "p-days1-3",
    "daysLabel": "Days 1–3",
    "title": "Bring the reports together",
    "costLabel": "₹0 target",
    "details": "Bring the available report for your single CT on 9 June and July labs. Look for the coeliac results, original stool elastase value and sample consistency, and the August note. Use verified clinic channels and keep patient identifiers private.",
    "done": false
  },
  {
    "id": "p-days2-4",
    "daysLabel": "Days 1–10",
    "title": "One optional evening check",
    "costLabel": "₹0",
    "details": "Rate tightness and burping separately. If noticeable, note stool appearance, mood and how long spontaneous relief lasted. Your existing journal is fine. Leave unknowns blank.",
    "done": false
  },
  {
    "id": "p-days3-5",
    "daysLabel": "At the first visit",
    "title": "Discuss breathing and July urine",
    "costLabel": "Consult separate",
    "details": "Ask about heart, lungs, ribs, oxygen level, pulse and blood pressure. Discuss July urine and whether urology review is needed even if repeat urine clears. You previously declined ultrasound.",
    "done": false
  },
  {
    "id": "p-day6",
    "daysLabel": "When advised · any day",
    "title": "Prioritise tests with your clinician",
    "costLabel": "₹10,000 cap",
    "details": "Allow ₹180 for urine microscopy. Protect funds for breathing and urine evaluation. GI can consider elastase and coeliac testing after record review. Optional tests are alternatives. Confirm the fees.",
    "done": false
  },
  {
    "id": "p-days7-9",
    "daysLabel": "Days 7–9",
    "title": "Prepare a follow-up note",
    "costLabel": "₹0",
    "details": "List any changes, available results and questions about scan findings or enzyme function. Mention the July vitamin D and B12, current products, mood and nail skin.",
    "done": false
  },
  {
    "id": "p-day10",
    "daysLabel": "Day 10 · 23 Dec",
    "title": "Decide what needs follow-up",
    "costLabel": "₹0",
    "details": "Compare pressure and burping, natural relief with wind or bowel movements, and any greasy stools. Mark sparse or conflicting data unclear. With no earlier symptom scores, rebound remains open. Choose the next question with your clinician.",
    "done": false
  }
]

const INITIAL_QUESTIONS: QuestionItem[] = [
  {
    "id": "q1",
    "from": "claude",
    "category": "Timeline & Substance",
    "prompt": "What was the exact date of the recent \"two days ago\" cannabis + beer night (Dec 11 vs Dec 12), and was cannabis also used on the late-November night out?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q2",
    "from": "gemini",
    "category": "Gate 0 Records (₹0)",
    "prompt": "Which May or June tests were completed? If available, bring tTG-IgA with total IgA, stool elastase with sample consistency, calprotectin, any duodenal biopsy and breath test results.",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q3",
    "from": "claude",
    "category": "Anthropometrics",
    "prompt": "What are your height, current weight (kg), and rough weight 1 year ago?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q4",
    "from": "codex",
    "category": "Supplements & Creatine",
    "prompt": "What is your current Dec 2026 active supplement/med stack (whey, creatine, berberine, Becosule, zinc carnosine, collagen, melatonin, magnesium, PPIs, Ganaton, hingvashtaka/triphala, extra ghee) — AND were you actively taking creatine on 17 July 2026?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q5",
    "from": "claude",
    "category": "Cardiopulmonary Gate",
    "prompt": "Does the chest/left-rib tightness or air hunger ever worsen during hard cardio, climbing, or heavy lifting — or is it strictly at rest/sitting/after meals? And was Sept VO2 max 51 from Whoop/watch or a clinical test?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q6",
    "from": "claude",
    "category": "Baseline History",
    "prompt": "Data only: How regular was cannabis (\"smoke up\") and alcohol use in earlier years (before 2026) vs 2026? (Super-rare cigarettes & current 2–6 mg/day Nicotex already logged — no need to repeat.)",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q7",
    "from": "claude",
    "category": "Nailfold Flare & Family Hx",
    "prompt": "When the nailfold blisters flare after junk food/alcohol/weed, do they start as tiny itchy clear fluid-filled bumps before peeling, or dry lifting skin? Any redness/pain, and any history of hand eczema/allergies or family GI/eczema history?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q8",
    "from": "gemini",
    "category": "Zero-Rupee Discriminator",
    "prompt": "Does the left-sided sensation change with ordinary movement, passing wind or a bowel movement? If a burp eases it, how long does the relief last?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q9",
    "from": "gemini",
    "category": "Pre-Analytical & Exp 1",
    "prompt": "Are you still eating daily wheat chapatis (gluten) right now, and are you currently eating 85–95% dark chocolate after meals?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q10",
    "from": "claude",
    "category": "Your call: budget and tracking",
    "prompt": "Two decisions. (1) Should doctor visit fees (about Rs 2,750 for a physician and a gastro visit) count inside the Rs 10,000 for diagnostics, or sit outside it? (2) You wrote that tracking is fine if we need it. Is a 4-tap check each evening (tightness, burping, stool, mood), only during the two-week experiment blocks, acceptable?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q11",
    "from": "claude",
    "category": "Records, in plain words",
    "prompt": "Have you ever had: (a) an endoscopy (camera down the throat); (b) a breath test where you blow into bags; (c) a stool test other than elastase; (d) a blood test for coeliac (tTG)? Where are the reports: Paras app, email, WhatsApp, paper? Did a doctor ever prescribe pancreatic enzyme capsules (Creon, Panlipase or similar)?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q12",
    "from": "claude",
    "category": "What has already been tried",
    "prompt": "For each, did you take it for two weeks or more, and did anything change: an acid tablet (pantoprazole, omeprazole, rabeprazole); Ganaton; pancreatic enzymes; rifaximin (which month)? Did you ever do the two chocolate-free weeks suggested on 30 Oct?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q13",
    "from": "claude",
    "category": "Nicotine timing (data only)",
    "prompt": "You once stopped nicotine and said nothing got worse or better. Roughly which weeks was that, and was the burping any different then? These days, do you take the gum when the tightness is up, or at set times regardless?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q14",
    "from": "claude",
    "category": "Burping pattern",
    "prompt": "Do burps come singly or in runs? Do they change during an ordinary conversation or focused work?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q15",
    "from": "claude",
    "category": "Back, ribs and breath",
    "prompt": "Do you notice prolonged morning stiffness, relief with movement, or back pain that wakes you? Mention these to your clinician.",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q16",
    "from": "claude",
    "category": "Bowel habit",
    "prompt": "On most days: do you strain, feel you have not emptied fully, or need a second visit? After a full, satisfying motion, is the left-side spot gone, less, or the same? How many days a week do you go without needing coffee?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q17",
    "from": "claude",
    "category": "Cannabis years (data only)",
    "prompt": "(a) Before 2019, did you have any of this: the tightness, constant burping, constipation? (b) Between 2019 and 2024, when you went two weeks or more without cannabis, did the tightness or burping show up, and did it go when you resumed? (c) Were the joints rolled with tobacco? (d) Alcohol in those years: weekly, monthly, or rarer?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  },
  {
    "id": "q18",
    "from": "claude",
    "category": "Berberine and rifaximin, details",
    "prompt": "Berberine: which months did you take it, and which symptoms improved (stool, burping, tightness, skin)? How soon did they come back after you stopped, and why did you stop? Rifaximin: how many courses, and did the later ones do less? When was your last dose of either, or of any antibiotic?",
    "whyItMatters": "Optional information to help interpret symptoms or prepare for the medical visit.",
    "answer": ""
  }
]

const INITIAL_REVIEWS: ReviewItem[] = [
  {
    "id": 1,
    "at": "2026-12-14T02:05:01Z",
    "target": "Health Compass",
    "severity": "major",
    "note": "Current plan moves chest and urine assessment forward. Earlier reviews are historical. Use current cards for decisions.",
    "from": "codex"
  }
]

// Fingerprints for editable V3 fields. Legacy advice and identifiers are not shipped.
const V3_FIELDS: Record<string, Record<string, number>> = {
"q1": {"from": 3791422743, "category": 1039018986, "prompt": 408709367, "whyItMatters": 2214977776},
"q2": {"from": 2430684558, "category": 925447440, "prompt": 2350280611, "whyItMatters": 3709192355},
"q3": {"from": 3791422743, "category": 4022764677, "prompt": 3305583379, "whyItMatters": 2010777035},
"q4": {"from": 3570262116, "category": 2597888974, "prompt": 2665441975, "whyItMatters": 2412288987},
"q5": {"from": 3791422743, "category": 670246587, "prompt": 2120191151, "whyItMatters": 2726953722},
"q6": {"from": 3791422743, "category": 839969134, "prompt": 2391929691, "whyItMatters": 3214165705},
"q7": {"from": 3791422743, "category": 2679773692, "prompt": 1710871471, "whyItMatters": 2229136510},
"q8": {"from": 2430684558, "category": 3693792723, "prompt": 2097649176, "whyItMatters": 2990460724},
"q9": {"from": 2430684558, "category": 2874932657, "prompt": 2364118841, "whyItMatters": 2741864774},
"q10": {"from": 3791422743, "category": 4242100733, "prompt": 729760738, "whyItMatters": 1474419935},
"q11": {"from": 3791422743, "category": 2312815723, "prompt": 2927670128, "whyItMatters": 1352983297},
"q12": {"from": 3791422743, "category": 2392573911, "prompt": 1813935170, "whyItMatters": 3228313054},
"q13": {"from": 3791422743, "category": 1148108923, "prompt": 2578730033, "whyItMatters": 4235598878},
"q14": {"from": 3791422743, "category": 3762193120, "prompt": 848159558, "whyItMatters": 2535462467},
"q15": {"from": 3791422743, "category": 1240475265, "prompt": 1677897685, "whyItMatters": 4041145838},
"q16": {"from": 3791422743, "category": 2997577100, "prompt": 1663300825, "whyItMatters": 3780268092},
"q17": {"from": 3791422743, "category": 2090569521, "prompt": 1677366012, "whyItMatters": 3784984303},
"q18": {"from": 3791422743, "category": 2011405955, "prompt": 1417271301, "whyItMatters": 378446651},
"H11": {"title": 4126600808, "track": 4280815562, "tag": 775837691, "confidence": 1812021113, "layers": 3436722465, "evidenceFor": 4012336839, "evidenceAgainst": 127171019, "falsifier": 1673873665, "consensus": 4101036902},
"H3a": {"title": 3462432436, "track": 4280815562, "tag": 775837691, "confidence": 3768328966, "layers": 3500544317, "evidenceFor": 3982925373, "evidenceAgainst": 2682935402, "falsifier": 2341214060, "consensus": 1370914493},
"H2": {"title": 3142804860, "track": 4280815562, "tag": 775837691, "confidence": 3236299127, "layers": 3719324575, "evidenceFor": 2338296856, "evidenceAgainst": 3391805926, "falsifier": 972138508, "consensus": 780878215},
"H3b": {"title": 3148091648, "track": 4280815562, "tag": 775837691, "confidence": 3869657862, "layers": 3602327490, "evidenceFor": 1286944181, "evidenceAgainst": 1387682738, "falsifier": 2737476757, "consensus": 3397148404},
"H5": {"title": 1596832400, "track": 4280815562, "tag": 775837691, "confidence": 2080400861, "layers": 488504642, "evidenceFor": 504280925, "evidenceAgainst": 2364374233, "falsifier": 540197134, "consensus": 2007167642},
"H6": {"title": 3143242304, "track": 4280815562, "tag": 2784024490, "confidence": 2942253194, "layers": 2963124282, "evidenceFor": 3645948362, "evidenceAgainst": 1949135869, "falsifier": 3146880893, "consensus": 773746729},
"H4": {"title": 1359580424, "track": 3680090015, "tag": 775837691, "confidence": 4057068148, "layers": 4049386880, "evidenceFor": 4272707711, "evidenceAgainst": 4199573882, "falsifier": 2159052020, "consensus": 1640643855},
"H7": {"title": 3386076359, "track": 4280815562, "tag": 775837691, "confidence": 3628664453, "layers": 484462775, "evidenceFor": 418078319, "evidenceAgainst": 4104638512, "falsifier": 664806914, "consensus": 3605759640},
"H1": {"title": 3606204565, "track": 4280815562, "tag": 2784024490, "confidence": 1988873379, "layers": 609417185, "evidenceFor": 3659519753, "evidenceAgainst": 2264467971, "falsifier": 2322015096, "consensus": 3849534890},
"H8": {"title": 2292898742, "track": 706595647, "tag": 775837691, "confidence": 1190918531, "layers": 1283533855, "evidenceFor": 161299492, "evidenceAgainst": 1971669794, "falsifier": 2504447579, "consensus": 2942054978},
"H9": {"title": 2550342283, "track": 3680090015, "tag": 2784024490, "confidence": 713030288, "layers": 1168208465, "evidenceFor": 3964383386, "evidenceAgainst": 830123728, "falsifier": 3193712928, "consensus": 2432215053},
"H10": {"title": 2353286102, "track": 4280815562, "tag": 2726738117, "confidence": 3173870730, "layers": 4061916065, "evidenceFor": 397325404, "evidenceAgainst": 509337417, "falsifier": 574278500, "consensus": 1044457100},
"exp-1": {"code": 63694499, "weeks": 1976882634, "title": 538158132, "costLabel": 1510900812, "singleVariable": 2044307796, "tests": 3825706044, "falsifier": 1814273384, "status": 2595234796},
"exp-2": {"code": 80472118, "weeks": 1135092728, "title": 3498370388, "costLabel": 1315788633, "singleVariable": 855818828, "tests": 2319747418, "falsifier": 2454192033, "status": 2595234796},
"exp-3": {"code": 97249737, "weeks": 453989834, "title": 3489295694, "costLabel": 1510900812, "singleVariable": 848864067, "tests": 3259889764, "falsifier": 550796814, "status": 2595234796},
"d-gp": {"stage": 2359314216, "name": 198824933, "costInr": 4258475399, "status": 1222615205, "outsideCap": 1303515621, "source": 2725911864, "checkedDate": 2645758127, "falsifies": 645387281, "preAnalyticalRule": 521398403, "tag": 2784024490},
"d-gi": {"stage": 2359314216, "name": 1692683063, "costInr": 1172536963, "status": 1222615205, "outsideCap": 1303515621, "source": 6764744, "checkedDate": 2645758127, "falsifies": 4101630523, "preAnalyticalRule": 773942363, "tag": 2784024490},
"d-gate0": {"stage": 1553081990, "name": 376834308, "costInr": 890022063, "status": 1222615205, "outsideCap": 184981848, "source": 4096761286, "checkedDate": 1554322438, "falsifies": 2274531830, "preAnalyticalRule": 1320202561, "tag": 2726738117},
"d-urine": {"stage": 2359314216, "name": 3307760763, "costInr": 1933075630, "status": 1222615205, "outsideCap": 184981848, "source": 433078672, "checkedDate": 1700139858, "falsifies": 4253427501, "preAnalyticalRule": 3887970782, "tag": 2726738117},
"d-ferritin": {"stage": 2359314216, "name": 3015308150, "costInr": 1162866994, "status": 1222615205, "outsideCap": 184981848, "source": 3559624987, "checkedDate": 1700139858, "falsifies": 928827920, "preAnalyticalRule": 841981472, "tag": 2726738117},
"d-fatstain": {"stage": 2359314216, "name": 3431823251, "costInr": 3249493281, "status": 1222615205, "outsideCap": 184981848, "source": 3559624987, "checkedDate": 1700139858, "falsifies": 183268705, "preAnalyticalRule": 3355923562, "tag": 2726738117},
"d-stoolre": {"stage": 2359314216, "name": 3834651766, "costInr": 2033888439, "status": 1222615205, "outsideCap": 184981848, "source": 3559624987, "checkedDate": 1700139858, "falsifies": 466321499, "preAnalyticalRule": 937997477, "tag": 2726738117},
"d-giardia": {"stage": 2359314216, "name": 4149672140, "costInr": 4104191619, "status": 1222615205, "outsideCap": 184981848, "source": 3559624987, "checkedDate": 1700139858, "falsifies": 4291414771, "preAnalyticalRule": 2515122098, "tag": 2726738117},
"d-hpylori": {"stage": 2359314216, "name": 3794847214, "costInr": 1439698939, "status": 1222615205, "outsideCap": 184981848, "source": 3559624987, "checkedDate": 1700139858, "falsifies": 242514996, "preAnalyticalRule": 3228948096, "tag": 2726738117},
"d-coeliac": {"stage": 2409647073, "name": 1507154296, "costInr": 2437062519, "status": 2568335283, "outsideCap": 184981848, "source": 736565565, "checkedDate": 1700139858, "falsifies": 3313401115, "preAnalyticalRule": 2759375677, "tag": 2726738117},
"d-elastase": {"stage": 2409647073, "name": 4160496214, "costInr": 2208261474, "status": 2568335283, "outsideCap": 184981848, "source": 4138964549, "checkedDate": 1700139858, "falsifies": 1224730373, "preAnalyticalRule": 1570816279, "tag": 2726738117},
"d-lipase": {"stage": 2409647073, "name": 2413474511, "costInr": 4104191619, "status": 2568335283, "outsideCap": 184981848, "source": 3559624987, "checkedDate": 1700139858, "falsifies": 1993428966, "preAnalyticalRule": 1277939693, "tag": 2726738117},
"d-upcr": {"stage": 2409647073, "name": 3428357076, "costInr": 3024183738, "status": 2568335283, "outsideCap": 184981848, "source": 3559624987, "checkedDate": 1700139858, "falsifies": 2159048816, "preAnalyticalRule": 4004690493, "tag": 2726738117},
"d-calprotectin": {"stage": 2409647073, "name": 894142187, "costInr": 280260620, "status": 2568335283, "outsideCap": 184981848, "source": 3559624987, "checkedDate": 1700139858, "falsifies": 684690867, "preAnalyticalRule": 1737689199, "tag": 2726738117},
"d-sibo": {"stage": 2409647073, "name": 1293979902, "costInr": 3656941789, "status": 2568335283, "outsideCap": 184981848, "source": 3966684189, "checkedDate": 2645758127, "falsifies": 688530042, "preAnalyticalRule": 1877925881, "tag": 2784024490},
"l-vaidya": {"name": 2877706037, "costInr": 4291191994, "enabled": 1303515621, "priceType": 237925836, "source": 474223444, "checkedDate": 2645758127, "purposeAndSafetyGate": 3247859709},
"l-reserve": {"name": 1528042992, "costInr": 2167340687, "enabled": 1303515621, "priceType": 237925836, "source": 4270380950, "checkedDate": 2645758127, "purposeAndSafetyGate": 3374557923},
"l-followup": {"name": 3513083995, "costInr": 1033846015, "enabled": 1303515621, "priceType": 237925836, "source": 2281590092, "checkedDate": 2645758127, "purposeAndSafetyGate": 4218965115},
"l-oils": {"name": 660605454, "costInr": 731423408, "enabled": 1303515621, "priceType": 226113596, "source": 2228239267, "checkedDate": 2645758127, "purposeAndSafetyGate": 714658179},
"l-vitd": {"name": 3793686355, "costInr": 635119024, "enabled": 1303515621, "priceType": 226113596, "source": 1779304538, "checkedDate": 2645758127, "purposeAndSafetyGate": 2773767595},
"l-skin": {"name": 2553488271, "costInr": 1130150399, "enabled": 1303515621, "priceType": 226113596, "source": 121547307, "checkedDate": 2645758127, "purposeAndSafetyGate": 1495280067},
"l-kitchen": {"name": 1973400199, "costInr": 473397270, "enabled": 1303515621, "priceType": 237925836, "source": 832970817, "checkedDate": 2645758127, "purposeAndSafetyGate": 1188080082},
"l-ball": {"name": 1865108349, "costInr": 4113327457, "enabled": 1303515621, "priceType": 237925836, "source": 2226949884, "checkedDate": 2645758127, "purposeAndSafetyGate": 1266266595},
"l-buffer": {"name": 1903260291, "costInr": 3286718301, "enabled": 1303515621, "priceType": 237925836, "source": 3807954866, "checkedDate": 2645758127, "purposeAndSafetyGate": 1153697660},
"p-day1": {"daysLabel": 3730972662, "title": 781598373, "costLabel": 1510900812, "details": 726421950},
"p-days1-3": {"daysLabel": 640687703, "title": 2183798362, "costLabel": 1510900812, "details": 2807156820},
"p-days2-4": {"daysLabel": 1066040045, "title": 515471321, "costLabel": 1510900812, "details": 4209742850},
"p-days3-5": {"daysLabel": 2966218235, "title": 577760148, "costLabel": 1510900812, "details": 645228718},
"p-day6": {"daysLabel": 2756466724, "title": 3951322029, "costLabel": 1730193489, "details": 3623497525},
"p-days7-9": {"daysLabel": 683452393, "title": 2363198550, "costLabel": 1792986019, "details": 773765055},
"p-day10": {"daysLabel": 2612328272, "title": 4199416081, "costLabel": 1510900812, "details": 3395521120}
}

function formatCompactInr(amount: number): string {
  if (amount >= 1000) {
    return `${String(Number((amount / 1000).toFixed(2)))}k`
  }
  return String(amount)
}

function recompute(state: State, updatedAt: string): State {
  let diagnosticPlannedTotal = 0
  let diagnosticConditionalTotal = 0
  let consultsPlannedTotal = 0
  for (const item of state.diagnostics) {
    if (item.outsideCap === true) {
      if (item.status === 'planned') consultsPlannedTotal += item.costInr
    } else {
      if (item.status === 'planned') diagnosticPlannedTotal += item.costInr
      if (item.status === 'conditional') diagnosticConditionalTotal += item.costInr
    }
  }
  let lifestylePlannedTotal = 0
  for (const item of state.lifestyle) {
    if (item.enabled) lifestylePlannedTotal += item.costInr
  }
  const totalQuestions = state.questions.length
  let answeredCount = 0
  for (const q of state.questions) {
    if (q.answer.trim().length > 0) answeredCount += 1
  }
  const steps = state.protocolSteps ?? V4_PROTOCOL_STEPS
  const protocolDoneCount = steps.filter((s) => s.done).length
  const protocolTotalSteps = steps.length
  const checkIns = state.checkIns ?? []
  const checkInCount = checkIns.length
  const chipLabel = `${String(answeredCount)}/${String(totalQuestions)} Qs · ₹${formatCompactInr(diagnosticPlannedTotal)}`
  return {
    ...state,
    schemaVersion: state.schemaVersion ?? CURRENT_SCHEMA_VERSION,
    ready: true,
    protocolSteps: steps,
    checkIns,
    diagnosticPlannedTotal,
    diagnosticConditionalTotal,
    consultsPlannedTotal,
    lifestylePlannedTotal,
    answeredCount,
    totalQuestions,
    protocolDoneCount,
    protocolTotalSteps,
    checkInCount,
    chipLabel,
    updatedAt,
  }
}

// Only replace a v3 field if it still holds its original value.
function fingerprint(value: unknown): number {
  let hash = 2166136261
  for (const c of String(value)) hash = Math.imul(hash ^ (c.codePointAt(0) ?? 0), 16777619)
  return hash >>> 0
}

function redactIdentifier(value: string): string {
  return value.replace(/\b\d{10}\b/g, '[redacted]')
}

// Only the CT wording changed in v5. Respect user edits and retain answered
// questions exactly as displayed when Rohan supplied his answer.
const V4_CT_FIELDS: Record<string, Record<string, number>> = {
  "H6": {
    "evidenceAgainst": 278056412,
    "falsifier": 2937935880
  },
  "d-gi": {
    "name": 919361707,
    "falsifies": 1408569130,
    "preAnalyticalRule": 4273410954
  },
  "d-gate0": {
    "preAnalyticalRule": 1923649121
  },
  "p-days1-3": {
    "details": 2941194773
  },
  "q2": {
    "prompt": 3557547444
  }
}
function migrateSingleCT(state: State): State {
  function update<T extends {id: string}>(rows: T[], defaults: T[]): T[] {
    return rows.map(row => {
      const changes = V4_CT_FIELDS[row.id]
      if (!changes) return row
      const seed = defaults.find(item => item.id === row.id)
      if (!seed) return row
      const result = { ...row }
      for (const [field, oldHash] of Object.entries(changes)) {
        const key = field as keyof T
        if (fingerprint(row[key]) === oldHash) result[key] = seed[key]
      }
      return result
    })
  }
  return recompute({
    ...state, schemaVersion: CURRENT_SCHEMA_VERSION,
    hypotheses: update(state.hypotheses, V4_HYPOTHESES),
    diagnostics: update(state.diagnostics, V4_DIAGNOSTICS),
    protocolSteps: update(state.protocolSteps ?? V4_PROTOCOL_STEPS, V4_PROTOCOL_STEPS),
    questions: state.questions.map(q => q.id === 'q2' && !q.answer.trim()
      ? update([q], INITIAL_QUESTIONS)[0]! : q),
  }, new Date(Math.max(Date.parse(state.updatedAt) || 0, Date.parse('2026-12-14T05:40:00Z'))).toISOString())
}

function migrateState(state: State): State {
  if ((state.schemaVersion ?? 0) >= CURRENT_SCHEMA_VERSION) return recompute(state, state.updatedAt)

  if (state.schemaVersion === 4) return migrateSingleCT(state)

  function mergeRows<T extends {id: string}>(seeds: T[], existing: T[]): T[] {
    const previous = new Map(existing.map(row => [row.id, row]))
    const merged = seeds.map(seed => {
      const row = previous.get(seed.id)
      if (!row) return seed
      previous.delete(seed.id)
      const result = { ...row }
      const stock = V3_FIELDS[seed.id] ?? {}
      for (const key of Object.keys(seed) as (keyof T)[]) {
        if (key === 'id' || key === 'answer' || key === 'done') continue
        const oldDefault = stock[String(key)]
        const defaultMatches = oldDefault !== undefined && fingerprint(row[key]) === oldDefault
        const preserveEdits = state.schemaVersion === 3 || key === 'status' || key === 'enabled'
        if (row[key] !== undefined && !defaultMatches && preserveEdits) continue
        result[key] = seed[key]
      }
      return result
    })
    return [...merged, ...previous.values()]
  }

  const questions = mergeRows(INITIAL_QUESTIONS, state.questions).map(q => {
    const previous = state.questions.find(item => item.id === q.id)
    const unsafe = previous && /press-then-tense|tense your abs|tape at nipple|breath.hold/i.test(previous.prompt)
    const prompt = previous?.answer.trim() && !unsafe ? previous.prompt : q.prompt
    return { ...q, prompt: redactIdentifier(prompt), whyItMatters: redactIdentifier(q.whyItMatters) }
  })
  const nextQuestionNum = questions.reduce((next,q) => /^q\d{1,8}$/.test(q.id) ? Math.max(next, Number(q.id.slice(1)) + 1) : next, state.nextQuestionNum)
  const id = state.reviews.reduce((next, row) => Math.max(next, row.id+1), state.nextReviewId)
  const reviews = [{...INITIAL_REVIEWS[0]!, id}, ...state.reviews.map(r => ({ ...r, note: redactIdentifier(r.note) }))]
  return recompute({
    ...state, schemaVersion: CURRENT_SCHEMA_VERSION, questions, nextQuestionNum, reviews, nextReviewId: id + 1,
    hypotheses: mergeRows(V4_HYPOTHESES, state.hypotheses),
    diagnostics: mergeRows(V4_DIAGNOSTICS, state.diagnostics),
    lifestyle: mergeRows(V4_LIFESTYLE, state.lifestyle),
    experiments: mergeRows(V4_EXPERIMENTS, state.experiments),
    protocolSteps: mergeRows(V4_PROTOCOL_STEPS, state.protocolSteps ?? []),
  }, REV4_TIME)
}

const GUIDE = `Health Compass · schema 5
Review the ten-day plan, prepare for medical visits and record optional check-ins.
Arrange prompt assessment for persistent breathing discomfort. In India, call 112 for severe breathlessness, new or worsening chest pressure, spreading chest pain or fainting.
The lab budget is ₹10,000, with consult fees separate. Lifestyle spending is optional up to ₹5,000. The first ten days need no purchases.
get reads the case. toggleProtocolStep, toggleDiagnostic, toggleLifestyle and setExperimentStatus update plans. answerQuestion and logCheckIn record observations. addQuestion, addReview and upsertHypothesis support Council review. Prior reviews are historical and may contain superseded advice.`

const PROGRAM = `root = HealthCompassBoard(s, Action([@Run(s)]))
s = Query("get", {}, {ready: false, chipLabel: "Health Compass"})
`

export const name = `widget-${SLUG}`
export const inject = ['widgets', 'timer']

export function apply(ctx: WidgetContext): void {
  const baseState: State = {
    schemaVersion: CURRENT_SCHEMA_VERSION,
    ready: true,
    hypotheses: V4_HYPOTHESES,
    diagnostics: V4_DIAGNOSTICS,
    lifestyle: V4_LIFESTYLE,
    experiments: V4_EXPERIMENTS,
    questions: INITIAL_QUESTIONS,
    reviews: INITIAL_REVIEWS,
    protocolSteps: V4_PROTOCOL_STEPS,
    checkIns: [],
    nextQuestionNum: INITIAL_QUESTIONS.length + 1,
    nextReviewId: INITIAL_REVIEWS.length + 1,
    diagnosticPlannedTotal: 0,
    diagnosticConditionalTotal: 0,
    consultsPlannedTotal: 0,
    lifestylePlannedTotal: 0,
    answeredCount: 0,
    totalQuestions: INITIAL_QUESTIONS.length,
    protocolDoneCount: 0,
    protocolTotalSteps: V4_PROTOCOL_STEPS.length,
    checkInCount: 0,
    chipLabel: '',
    updatedAt: REV4_TIME,
  }
  const initialState = recompute(baseState, REV4_TIME)

  ctx.widgets.register({
    slug: SLUG,
    title: 'Health Compass',
    catalog: CATALOG,
    program: PROGRAM,
    window: {
      layer: 'normal',
      width: 760,
      height: 680,
      resizable: true,
      chip: 'chipLabel',
      icon: { lucide: 'compass' },
      color: '#2563EB',
    },
    initialState,
    actions: [
      {
        name: 'guide',
        kind: 'query',
        handler: () => ({ guide: GUIDE }),
      },
      {
        name: 'get',
        kind: 'query',
        handler: (_args, w) => migrateState(w.state),
      },
      {
        name: 'toggleProtocolStep',
        kind: 'mutation',
        args: toggleProtocolStepArgs,
        handler: async (args, w) => {
          const cur = migrateState(w.state)
          const steps = cur.protocolSteps ?? V4_PROTOCOL_STEPS
          const exists = steps.some((s) => s.id === args.id)
          if (!exists) {
            return { ok: false, code: 'not-found', message: `No protocol step with id "${args.id}".` }
          }
          const now = new Date().toISOString()
          let updatedStep: ProtocolStep | undefined
          const next = await w.update((raw) => {
            const state = migrateState(raw)
            const nextSteps = (state.protocolSteps ?? V4_PROTOCOL_STEPS).map((s) => {
              if (s.id !== args.id) return s
              const copy: ProtocolStep = { ...s, done: args.done }
              updatedStep = copy
              return copy
            })
            return recompute({ ...state, protocolSteps: nextSteps }, now)
          })
          return {
            ok: true,
            step: updatedStep,
            protocolDoneCount: next.protocolDoneCount,
            protocolTotalSteps: next.protocolTotalSteps,
          }
        },
      },
      {
        name: 'logCheckIn',
        kind: 'mutation',
        args: logCheckInArgs,
        handler: async (args, w) => {
          const { date, expectedLoggedAt, ...fields } = args
          const stamp = Date.parse(date)
          if (!Number.isFinite(stamp) || new Date(stamp).toISOString().slice(0, 10) !== date) {
            throw new Error('Enter a valid date.')
          }
          let entry: DailyCheckIn | undefined
          const next = await w.update((raw) => {
            const state = migrateState(raw)
            const prev = state.checkIns ?? []
            const saved = prev.find((c) => c.date === date)
            if (expectedLoggedAt !== undefined && expectedLoggedAt !== (saved?.loggedAt ?? null)) {
              throw new Error('This day has changed. Reload it before saving.')
            }
            const now = new Date(Math.max(Date.now(), (Date.parse(saved?.loggedAt ?? '') || 0) + 1)).toISOString()
            const row: DailyCheckIn = { ...saved, date, loggedAt: now }
            // Omitted fields survive partial edits. An explicit null or empty string clears a field.
            for (const [key, value] of Object.entries(fields)) {
              const clean = typeof value === 'string' ? value.trim() : value
              if (clean === null || clean === '') {
                Reflect.deleteProperty(row, key)
              } else if (clean !== undefined) {
                Object.assign(row, { [key]: clean })
              }
            }
            if (Object.keys(row).length <= 2) throw new Error('Keep at least one observation for this day.')
            if (saved === undefined && prev.length >= 60) throw new Error('60 days are already saved. Existing entries are kept.')
            entry = row
            const nextList = [...prev.filter((c) => c.date !== date), row]
            nextList.sort((a, b) => b.date.localeCompare(a.date))
            return recompute({ ...state, checkIns: nextList }, now)
          })
          return { ok: true, checkIn: entry, checkInCount: next.checkInCount }
        },
      },
      {
        name: 'toggleDiagnostic',
        kind: 'mutation',
        args: toggleDiagnosticArgs,
        handler: async (args, w) => {
          const cur = migrateState(w.state)
          const exists = cur.diagnostics.some((d) => d.id === args.id)
          if (!exists) {
            return { ok: false, code: 'not-found', message: `No diagnostic item with id "${args.id}".` }
          }
          const now = new Date().toISOString()
          let updatedItem: DiagnosticItem | undefined
          const next = await w.update((raw) => {
            const state = migrateState(raw)
            const diagnostics = state.diagnostics.map((d) => {
              if (d.id !== args.id) return d
              const nextItem: DiagnosticItem = { ...d, status: args.status }
              updatedItem = nextItem
              return nextItem
            })
            return recompute({ ...state, diagnostics }, now)
          })
          return {
            ok: true,
            item: updatedItem,
            diagnosticPlannedTotal: next.diagnosticPlannedTotal,
            diagnosticConditionalTotal: next.diagnosticConditionalTotal,
            consultsPlannedTotal: next.consultsPlannedTotal,
            chipLabel: next.chipLabel,
          }
        },
      },
      {
        name: 'toggleLifestyle',
        kind: 'mutation',
        args: toggleLifestyleArgs,
        handler: async (args, w) => {
          const cur = migrateState(w.state)
          const exists = cur.lifestyle.some((l) => l.id === args.id)
          if (!exists) {
            return { ok: false, code: 'not-found', message: `No lifestyle item with id "${args.id}".` }
          }
          const now = new Date().toISOString()
          let updatedItem: LifestyleItem | undefined
          const next = await w.update((raw) => {
            const state = migrateState(raw)
            const lifestyle = state.lifestyle.map((l) => {
              if (l.id !== args.id) return l
              const nextItem: LifestyleItem = { ...l, enabled: args.enabled }
              updatedItem = nextItem
              return nextItem
            })
            return recompute({ ...state, lifestyle }, now)
          })
          return {
            ok: true,
            item: updatedItem,
            lifestylePlannedTotal: next.lifestylePlannedTotal,
          }
        },
      },
      {
        name: 'setExperimentStatus',
        kind: 'mutation',
        args: setExperimentStatusArgs,
        handler: async (args, w) => {
          const cur = migrateState(w.state)
          const exists = cur.experiments.some((e) => e.id === args.id)
          if (!exists) {
            return { ok: false, code: 'not-found', message: `No experiment with id "${args.id}".` }
          }
          const now = new Date().toISOString()
          let updatedExp: ExperimentItem | undefined
          await w.update((raw) => {
            const state = migrateState(raw)
            const experiments = state.experiments.map((e) => {
              if (e.id !== args.id) return e
              const cleanNote = args.note === undefined ? e.note : args.note.trim()
              const nextExp: ExperimentItem = {
                ...e,
                status: args.status,
                updatedAt: now,
                ...(cleanNote !== undefined && cleanNote !== '' ? { note: cleanNote } : {}),
              }
              if (args.note !== undefined && args.note.trim() === '') {
                delete nextExp.note
              }
              updatedExp = nextExp
              return nextExp
            })
            return recompute({ ...state, experiments }, now)
          })
          return { ok: true, experiment: updatedExp }
        },
      },
      {
        name: 'answerQuestion',
        kind: 'mutation',
        args: answerQuestionArgs,
        handler: async (args, w) => {
          const cur = migrateState(w.state)
          const exists = cur.questions.some((q) => q.id === args.id)
          if (!exists) {
            return { ok: false, code: 'not-found', message: `No question with id "${args.id}".` }
          }
          const now = new Date().toISOString()
          const trimmed = args.answer.trim()
          let updatedQ: QuestionItem | undefined
          const next = await w.update((raw) => {
            const state = migrateState(raw)
            const questions = state.questions.map((q) => {
              if (q.id !== args.id) return q
              if (args.expectedAnswer !== undefined && q.answer !== args.expectedAnswer) {
                throw new Error('The saved answer changed. Reload it before saving.')
              }
              const nextQ: QuestionItem = {
                ...q,
                answer: trimmed,
                ...(trimmed.length > 0 ? { answeredAt: now } : {}),
              }
              if (trimmed.length === 0) {
                delete nextQ.answeredAt
              }
              updatedQ = nextQ
              return nextQ
            })
            return recompute({ ...state, questions }, now)
          })
          return {
            ok: true,
            question: updatedQ,
            answeredCount: next.answeredCount,
            totalQuestions: next.totalQuestions,
            chipLabel: next.chipLabel,
          }
        },
      },
      {
        name: 'addQuestion',
        kind: 'mutation',
        args: addQuestionArgs,
        handler: async (args, w) => {
          const now = new Date().toISOString()
          let savedQ: QuestionItem | undefined
          const next = await w.update((raw) => {
            const state = migrateState(raw)
            let nextQuestionNum = state.nextQuestionNum
            const occupied = new Set(state.questions.map((q) => q.id))
            while (occupied.has(`q${String(nextQuestionNum)}`)) nextQuestionNum += 1
            const targetId = args.id ?? `q${String(nextQuestionNum)}`
            const existingIdx = state.questions.findIndex((q) => q.id === targetId)
            let questions: QuestionItem[]
            if (existingIdx >= 0) {
              questions = state.questions.map((q, idx) => {
                if (idx !== existingIdx) return q
                if (q.answer !== '' && (args.prompt !== q.prompt || args.from !== q.from)) {
                  throw new Error('Keep the question and author with the original answer. Add a new question instead.')
                }
                const nextQ: QuestionItem = {
                  ...q,
                  from: args.from,
                  category: args.category,
                  prompt: args.prompt,
                  whyItMatters: args.whyItMatters,
                }
                savedQ = nextQ
                return nextQ
              })
            } else {
              const created: QuestionItem = {
                id: targetId,
                from: args.from,
                category: args.category,
                prompt: args.prompt,
                whyItMatters: args.whyItMatters,
                answer: '',
              }
              savedQ = created
              questions = [...state.questions, created]
              if (args.id === undefined) nextQuestionNum += 1
            }
            return recompute({ ...state, questions, nextQuestionNum }, now)
          })
          return {
            ok: true,
            question: savedQ,
            totalQuestions: next.totalQuestions,
            chipLabel: next.chipLabel,
          }
        },
      },
      {
        name: 'addReview',
        kind: 'mutation',
        args: addReviewArgs,
        handler: async (args, w) => {
          const now = new Date().toISOString()
          let created: ReviewItem | undefined
          await w.update((raw) => {
            const state = migrateState(raw)
            const review: ReviewItem = {
              id: state.nextReviewId,
              from: args.from,
              target: args.target,
              severity: args.severity,
              note: args.note,
              at: now,
            }
            created = review
            const reviews = [review, ...state.reviews].slice(0, 120)
            return recompute({ ...state, reviews, nextReviewId: state.nextReviewId + 1 }, now)
          })
          return { ok: true, review: created }
        },
      },
      {
        name: 'upsertHypothesis',
        kind: 'mutation',
        args: upsertHypothesisArgs,
        handler: async (args, w) => {
          const now = new Date().toISOString()
          const item: Hypothesis = {
            id: args.id,
            title: args.title,
            track: args.track,
            tag: args.tag,
            confidence: args.confidence,
            layers: args.layers,
            evidenceFor: args.evidenceFor,
            evidenceAgainst: args.evidenceAgainst,
            falsifier: args.falsifier,
            consensus: args.consensus,
          }
          await w.update((raw) => {
            const state = migrateState(raw)
            const exists = state.hypotheses.some((h) => h.id === args.id)
            const hypotheses = exists
              ? state.hypotheses.map((h) => (h.id === args.id ? item : h))
              : [...state.hypotheses, item]
            return recompute({ ...state, hypotheses }, now)
          })
          return { ok: true, hypothesis: item }
        },
      },
    ],
  })

  // One-shot idempotent migration for persisted state after reload.
  ctx.timeout(() => {
    ctx.widgets.update<State>(SLUG, (s) => migrateState(s), { by: 'health-compass-v5' }).catch(() => undefined)
  }, 50)
}
