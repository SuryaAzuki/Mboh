import { CIRCUIT_SPECS } from './trackMath';
import {
  BIKE_CLASSES,
  type BikeClassId,
  type CircuitId,
  COUNTRY_NAMES,
  type RaceResultEntry,
  type SessionType,
  type TeamLivery,
  type WeatherPhase,
} from './types';

export interface RaceCommentary {
  caster: string;
  headline: string;
  lines: string[];
}

export interface MinimalVoiceInfo {
  name: string;
  lang: string;
  default?: boolean;
}

const MALE_VOICE_HINTS =
  /\b(male|daniel|david|mark|alex|arthur|george|guy|ryan|andrew|brian|fred|aaron|thomas|oliver|james|liam|christopher|eric|roger|steffan|rishi|sean|gordon|lee|malcolm|reed|ralph|albert|bruce|junior|eddy|rocko|grandpa|william|connor|mitchell|wayne|sam|richard|ravi|prabhat|abeo|en-gb.*male|en-us.*male|en-us-x-tpd|en-us-x-iom|en-us-x-iol|en-gb-x-gbb|en-gb-x-gbd|en-gb-x-rjs|en-au-x-aub|en-au-x-aud)\b/i;

const FEMALE_VOICE_HINTS =
  /\b(female|woman|lady|girl|samantha|victoria|karen|moira|tessa|kate|serena|susan|zira|hazel|aria|jenny|libby|sonia|natasha|fiona|allison|ava|nicky|emily|claire|veena|helena|sabina|hedda|hortense|julie|pauline|catherine|laura|monica|lucia|amara|neerja|eva|elsa|kathy|princess|vicki|ana|emma|michelle|clara|molly|maisie|heera|linda|sara|sarah|rachel|nicole|joanna|salli|ivy|kendra|kimberly|amy|shelley|sandy|flo|ellen|nora|melanie|grandma|siri|google us english|google uk english female|chrome os us english|en-us-x-sfg|en-us-x-tpf|en-us-x-iob|en-gb-x-gba|en-gb-x-gbc|en-au-x-aua|en-au-x-auc)\b/i;

export function isProbablyFemaleVoice(voice: MinimalVoiceInfo | null | undefined): boolean {
  if (!voice) return false;
  const name = voice.name.toLowerCase();
  if (/\bmale\b/.test(name) && !/\bfemale\b/.test(name)) return false;
  return FEMALE_VOICE_HINTS.test(name);
}

export function isConfirmedMaleVoice(voice: MinimalVoiceInfo | null | undefined): boolean {
  if (!voice) return false;
  if (isProbablyFemaleVoice(voice)) return false;
  return MALE_VOICE_HINTS.test(voice.name);
}

export function pickMaleEnglishVoice<T extends MinimalVoiceInfo>(voices: T[]): T | null {
  if (!voices || voices.length === 0) return null;

  // NEVER allow female or unconfirmed generic OS voices (which default to female in Chrome/Windows)
  const confirmedMaleEnglish = voices.filter(
    (v) => v.lang.toLowerCase().startsWith('en') && isConfirmedMaleVoice(v),
  );
  const pool =
    confirmedMaleEnglish.length > 0
      ? confirmedMaleEnglish
      : voices.filter((v) => !v.lang && isConfirmedMaleVoice(v));

  if (pool.length === 0) return null;

  let bestVoice: T | null = null;
  let bestScore = -Infinity;

  for (const voice of pool) {
    let score = 0;
    const name = voice.name.toLowerCase();
    const lang = voice.lang.toLowerCase();
    if (lang.startsWith('en-gb')) score += 18;
    else if (lang.startsWith('en-us')) score += 14;
    else if (lang.startsWith('en-au') || lang.startsWith('en-ie') || lang.startsWith('en')) score += 10;

    if (MALE_VOICE_HINTS.test(name)) score += 90;
    if (name.includes('google uk english male')) score += 45;
    if (name.includes('microsoft') && MALE_VOICE_HINTS.test(name)) score += 30;
    if (name.includes('natural') || name.includes('online')) score += 6;
    if (voice.default) score += 2;

    if (score > bestScore) {
      bestScore = score;
      bestVoice = voice;
    }
  }

  return bestVoice;
}

export function buildPreRaceCommentary(params: {
  circuitId: CircuitId;
  bikeClass: BikeClassId;
  sessionType: SessionType;
  playerLivery: TeamLivery;
  playerGridPos: number;
  totalRiders: number;
  weatherPhase?: WeatherPhase;
}): RaceCommentary {
  const circuit = CIRCUIT_SPECS[params.circuitId] ?? CIRCUIT_SPECS.lusail;
  const classSpec = BIKE_CLASSES[params.bikeClass];
  const country = COUNTRY_NAMES[params.playerLivery.nationality] ?? 'World';
  const rider = params.playerLivery.riderName;
  const num = params.playerLivery.number;
  const team = params.playerLivery.name;

  if (params.sessionType === 'qualifying') {
    return {
      caster: 'Marco Bellini · Trackside Feed',
      headline: `Qualifying Time Attack at ${circuit.name}`,
      lines: [
        `Alright race fans, welcome trackside in ${circuit.country}. One flying lap, ${circuit.corners} demanding corners, and every tenth of a second counts today.`,
        `Number ${num}, ${rider} representing ${country} on the ${team} ${classSpec.label} machine, rolls onto clear asphalt — let's see what kind of pace he puts down.`,
      ],
    };
  }

  const gridPhrase =
    params.playerGridPos === 1
      ? `is right on pole position leading the field into Turn 1`
      : params.playerGridPos <= 3
      ? `launches right from the front row in P${params.playerGridPos}`
      : params.playerGridPos <= 9
      ? `starts inside the top ten from P${params.playerGridPos}`
      : `has real work to do fighting through traffic from P${params.playerGridPos} out of ${params.totalRiders} bikes`;

  return {
    caster: 'Marco Bellini · Trackside Feed',
    headline: `Grid Ready at ${circuit.name}`,
    lines: [
      `Good afternoon everybody, we are live from ${circuit.name} in ${circuit.country}. The marshals have cleared the grid and are waving the green flags — clear skies right now, though radar shows random rain patches could hit the track later.`,
      `Keep a close eye on number ${num}, ${rider} from ${country} for ${team} — he ${gridPhrase}. Engines are warmed up, lights are about to go out in this ${classSpec.label} showdown.`,
    ],
  };
}

export function buildPostRaceCommentary(params: {
  circuitId: CircuitId;
  bikeClass: BikeClassId;
  sessionType: SessionType;
  results: RaceResultEntry[];
  weatherHadRain: boolean;
  careerOutcome?: {
    pointsEarned: number;
    seasonRank: number;
    promotedTo: BikeClassId | null;
    wonChampionship: boolean;
  } | null;
}): RaceCommentary {
  const circuit = CIRCUIT_SPECS[params.circuitId] ?? CIRCUIT_SPECS.lusail;
  const classSpec = BIKE_CLASSES[params.bikeClass];
  const winner = params.results[0];
  const second = params.results[1];
  const player = params.results.find((r) => r.isPlayer) ?? winner;

  if (params.sessionType === 'qualifying') {
    const isPole = player && player.rank === 1;
    return {
      caster: 'Marco Bellini · Parc Fermé',
      headline: isPole
        ? `Pole Position for #${player.livery.number} ${player.name}!`
        : `Qualifying Locked — P${player?.rank ?? 1} on the Grid`,
      lines: [
        isPole
          ? `What an incredible flying lap by ${player.name} on the ${player.livery.name} bike, clocking ${player.topSpeedKmh} kilometers an hour around ${circuit.name}!`
          : `${winner.name} grabs pole at ${circuit.name}, and number ${player.livery.number} ${player.name} locks in P${player.rank} for the ${classSpec.label} main race.`,
        `The twenty-two bike starting grid is officially set — get ready for lights out.`,
      ],
    };
  }

  const weatherLine = params.weatherHadRain
    ? `Those sudden rain patches turned the racing line into a real test of nerve, and everybody had to adapt fast on wet tarmac.`
    : `Pure flat-out dry pace from start to finish across all ${circuit.corners} corners of ${circuit.name}.`;

  let finishHeadline = `${winner?.name ?? 'Champion'} Wins in ${circuit.country}!`;
  let playerSummary = '';

  if (player?.rank === 1) {
    finishHeadline = `What a Victory for #${player.livery.number} ${player.name}!`;
    playerSummary = `Man, what a ride by ${player.name} for ${COUNTRY_NAMES[player.livery.nationality]}, hitting ${player.topSpeedKmh} kilometers an hour${
      second ? ` and holding off ${second.name} to take the checkered flag` : ''
    }! ${weatherLine}`;
  } else if (player && player.rank <= 3) {
    finishHeadline = `Parc Fermé Podium — P${player.rank} for ${player.name}!`;
    playerSummary = `${winner.name} takes the win today, while ${player.name} brings ${player.livery.name} straight onto the podium peaking at ${player.topSpeedKmh} kilometers an hour. ${weatherLine}`;
  } else if (player) {
    playerSummary = `${winner?.name} crosses the line first at ${circuit.name}, and number ${player.livery.number} ${player.name} brings it home P${player.rank} at ${player.topSpeedKmh} kilometers an hour. ${weatherLine}`;
  }

  let careerLine = '';
  if (params.careerOutcome) {
    if (params.careerOutcome.promotedTo) {
      careerLine = ` Huge news in the paddock — finishing P${params.careerOutcome.seasonRank} out of 22 locks in his promotion to ${BIKE_CLASSES[params.careerOutcome.promotedTo].label}!`;
    } else if (params.careerOutcome.wonChampionship) {
      careerLine = ` History made right here — he is officially your MotoGP World Champion!`;
    } else {
      careerLine = ` Another ${params.careerOutcome.pointsEarned} championship points on the board puts him P${params.careerOutcome.seasonRank} in the season standings.`;
    }
  }

  return {
    caster: 'Marco Bellini · Parc Fermé',
    headline: finishHeadline,
    lines: [`${playerSummary}${careerLine}`],
  };
}

let activeSpeechId = 0;
let activeTimerId: number | null = null;
let activePollId: number | null = null;
let activeVoiceChangeCleanup: (() => void) | null = null;

function clearActiveCommentaryTimers(): void {
  if (typeof window !== 'undefined') {
    if (activeTimerId !== null) {
      window.clearTimeout(activeTimerId);
      activeTimerId = null;
    }
    if (activePollId !== null) {
      window.clearInterval(activePollId);
      activePollId = null;
    }
  }
  if (activeVoiceChangeCleanup) {
    activeVoiceChangeCleanup();
    activeVoiceChangeCleanup = null;
  }
}

export function estimateCommentaryDurationMs(text: string): number {
  const words = text.trim().split(/\s+/).filter(Boolean).length;
  // Natural male broadcaster cadence (~140 wpm => ~430ms per word)
  return Math.max(3600, Math.min(18000, Math.round(words * 430 + 900)));
}

export function speakCommentaryText(
  text: string,
  muted: boolean,
  options?: {
    onDone?: () => void;
    fallbackMs?: number;
  },
): void {
  stopCommentarySpeech();
  const sessionId = ++activeSpeechId;
  const estMs = options?.fallbackMs ?? estimateCommentaryDurationMs(text);

  const finish = () => {
    if (sessionId !== activeSpeechId) return;
    clearActiveCommentaryTimers();
    options?.onDone?.();
  };

  if (typeof window === 'undefined') {
    options?.onDone?.();
    return;
  }

  // When muted or without SpeechSynthesis support, hold scenic broadcast timing cleanly
  if (muted || !('speechSynthesis' in window)) {
    activeTimerId = window.setTimeout(
      finish,
      options?.fallbackMs ?? Math.min(4800, Math.max(3000, estMs * 0.45)),
    );
    return;
  }

  try {
    const synth = window.speechSynthesis;
    synth.cancel();

    const startTime = performance.now();
    let speechStarted = false;
    let utterCompleted = false;
    const hardCapMs = Math.max(40000, estMs * 2.5);
    const silentHoldMs = options?.fallbackMs ?? Math.min(4800, Math.max(3000, estMs * 0.45));

    // Watchdog extends as long as synth.speaking/pending is active so long male speech NEVER cuts off mid-sentence
    activePollId = window.setInterval(() => {
      if (sessionId !== activeSpeechId) return;
      const elapsed = performance.now() - startTime;
      if (elapsed >= hardCapMs) {
        finish();
        return;
      }
      if (synth.speaking || synth.pending) {
        speechStarted = true;
        if (activeTimerId !== null) {
          window.clearTimeout(activeTimerId);
          activeTimerId = window.setTimeout(finish, Math.max(6000, estMs));
        }
      } else if (speechStarted && utterCompleted) {
        finish();
      }
    }, 200);

    // Fallback fuse in case browser blocks speechSynthesis silently
    activeTimerId = window.setTimeout(finish, Math.max(silentHoldMs, estMs + 2400));

    const launchUtterance = () => {
      if (sessionId !== activeSpeechId) return;
      const maleVoice = pickMaleEnglishVoice(synth.getVoices());
      // Strictly refuse to speak if only a female or unconfirmed default voice is installed
      if (!maleVoice) {
        clearActiveCommentaryTimers();
        const elapsed = performance.now() - startTime;
        activeTimerId = window.setTimeout(finish, Math.max(0, silentHoldMs - elapsed));
        return;
      }

      const utter = new SpeechSynthesisUtterance(text);
      utter.voice = maleVoice;
      utter.lang = maleVoice.lang;
      utter.pitch = 0.84;
      utter.rate = 0.96;
      utter.volume = 0.94;

      utter.onstart = () => {
        speechStarted = true;
      };

      utter.onend = () => {
        if (sessionId !== activeSpeechId) return;
        utterCompleted = true;
        const elapsed = performance.now() - startTime;
        // Finish immediately once male speech ends (or hold full broadcast duration if empty synth closed immediately)
        if (elapsed >= 600) {
          finish();
        } else {
          clearActiveCommentaryTimers();
          const targetWait = options?.fallbackMs ?? Math.max(3200, Math.min(6200, estMs * 0.6));
          activeTimerId = window.setTimeout(finish, Math.max(0, targetWait - elapsed));
        }
      };

      utter.onerror = () => {
        if (sessionId !== activeSpeechId) return;
        utterCompleted = true;
        clearActiveCommentaryTimers();
        const elapsed = performance.now() - startTime;
        activeTimerId = window.setTimeout(finish, Math.max(0, silentHoldMs - elapsed));
      };

      synth.speak(utter);
    };

    const immediateMale = pickMaleEnglishVoice(synth.getVoices());
    if (immediateMale) {
      launchUtterance();
    } else if (typeof synth.addEventListener === 'function') {
      let launched = false;
      const triggerLaunch = () => {
        if (launched || sessionId !== activeSpeechId) return;
        launched = true;
        cleanup();
        launchUtterance();
      };
      // Wait up to 900ms for Chrome async male voice catalog (e.g. Google UK English Male) even if local female voices loaded first
      const onVoicesChanged = () => {
        if (pickMaleEnglishVoice(synth.getVoices())) {
          triggerLaunch();
        }
      };
      const voicePoll = window.setInterval(onVoicesChanged, 50);
      const voiceTimeout = window.setTimeout(triggerLaunch, 900);
      const cleanup = () => {
        window.clearInterval(voicePoll);
        window.clearTimeout(voiceTimeout);
        synth.removeEventListener('voiceschanged', onVoicesChanged);
      };
      activeVoiceChangeCleanup = cleanup;
      synth.addEventListener('voiceschanged', onVoicesChanged);
    } else {
      launchUtterance();
    }
  } catch {
    clearActiveCommentaryTimers();
    activeTimerId = window.setTimeout(
      finish,
      options?.fallbackMs ?? Math.min(4800, Math.max(3000, estMs * 0.45)),
    );
  }
}

export function stopCommentarySpeech(): void {
  activeSpeechId++;
  clearActiveCommentaryTimers();
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) return;
  try {
    window.speechSynthesis.cancel();
  } catch {
    // Ignore
  }
}
