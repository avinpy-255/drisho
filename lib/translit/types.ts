export type CandidateSource = "dictionary" | "wordlist" | "phonetic" | "variant" | "original";

export interface TranslitCandidate {
  bengali: string;
  source: CandidateSource;
  uses: number;
}

