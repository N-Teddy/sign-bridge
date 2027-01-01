import { normalise, type Lang } from '../signs/text-to-signs';

/** Everyday words that give a language away. Words that exist in both are left out below. */
const WORDS: Record<Lang, string> = {
  en: `the a an is are was were be been am i you he she it we they my your his her our their this that these those
    and or but not with for from of to in at by as if so than then there here what who where when why how which
    do does did done can could will would should must may have has had get got go going come came want need like
    know think see say said tell ask give take make work help wait meet meeting meetings nice good great morning afternoon
    evening night today tomorrow yesterday now later again slow slowly fast hello hi hey goodbye bye thanks thank
    please sorry yes yeah no okay welcome name friend friends room bathroom toilet office left right deaf hearing sign
    language learn understand i'm i'll i've don't can't it's you're that's what's very much many some any all up
    down out about because after before first last one two three four five six seven eight nine ten day week time
    people man woman child house home food water eat drink`,
  fr: `le la les l' un une des du de d' et ou où mais donc je j' tu il elle on nous vous ils elles me m' te t' se s'
    ce c' cet cette ces mon ma mes ton ta tes son sa ses notre nos votre vos leur leurs que qu' qui quoi quel quelle
    quels quelles comment quand pourquoi combien est es suis sommes êtes sont était être ai as avons avez ont avoir
    fait faire va vas vais allez aller allons vient viens venez venir veux veut voulez vouloir peux peut pouvez
    pas ne n' plus jamais rien très trop bien bon bonne mal avec sans pour par dans sur sous chez en au aux y à
    bonjour bonsoir salut merci beaucoup s'il plaît pardon désolé désolée excusez oui non bienvenue nom ami amie amis
    appelle appelles appelez travail travaille travailler bureau salle réunion toilettes gauche droite ici là bas
    aujourd'hui demain hier matin soir nuit après midi encore lentement attendre attendez aider aidez besoin
    sourd sourde entendant signer signe signes apprendre comprends comprendre comprenez rencontrer enchanté
    deux trois quatre cinq sept huit neuf dix jour semaine heure temps homme femme enfant maison manger boire eau`,
};
const split = (text: string) => normalise(text, 'fr');
const [EN, FR] = [new Set(split(WORDS.en)), new Set(split(WORDS.fr))];

/** Above zero for English, below zero for French: how many more words speak for the one than for the other. */
export function englishLead(text: string): number {
  return split(text).reduce((lead, word) => lead + Number(EN.has(word)) - Number(FR.has(word)), 0);
}

/** The language of a few words; `fallback` when they could be either. */
export function languageOf(text: string, fallback: Lang): Lang {
  const lead = englishLead(text);
  return lead > 0 ? 'en' : lead < 0 ? 'fr' : fallback;
}
