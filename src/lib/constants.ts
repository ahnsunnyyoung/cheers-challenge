export const PINT_PROMPTS_POOL = [
  "What animal would you be when drunk?",
  "Your embarrassing nickname growing up?",
  "Worst pickup line you've ever used?",
  "If you were a superhero, what would be your useless power?",
  "What's your drunk alter ego's name?",
  "Celebrity you look like after 5 drinks?",
  "Your signature dance move name?",
  "What would you do with $1 million right now?",
  "If your life was a movie, what genre?",
  "Your perfect last meal on earth?",
  "What's the weirdest thing you've eaten?",
  "Your biggest flex right now?",
  "Sing or dance?",
  "Beach or mountains?",
  "Dogs or cats?",
  "Coffee or tea?",
  "Pizza or burger?",
  "What's your go-to karaoke song?",
  "Your hidden talent nobody knows about?",
  "What would your warning label say?",
  "If you could fight one celebrity, who?",
  "Your most irrational fear?",
  "What would you name your bar?",
  "Your spirit animal when partying?",
  "Describe yourself in a movie title",
  "Your drunk food order?",
  "What's your superpower after 3 drinks?",
  "Your theme song walking into a room?",
  "What's your signature cocktail called?",
  "Your reality TV show title?",
  "Best excuse for being late?",
  "Your wrestling entrance name?",
  "What would your autobiography be called?",
  "Your most useless skill?",
  "If you were a sauce, which one?",
  "Your ideal zombie apocalypse teammate?"
];

export const PROJECT_DURATION_HOURS = 24;

export function getRandomPrompts(count: number = 12): string[] {
  const shuffled = [...PINT_PROMPTS_POOL].sort(() => Math.random() - 0.5);
  return shuffled.slice(0, count);
}
