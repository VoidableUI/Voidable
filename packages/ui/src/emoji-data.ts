export type EmojiCategory = 'smileys' | 'gestures' | 'symbols' | 'objects' | 'nature';

export interface EmojiEntry {
  emoji: string;
  label: string;
  category: EmojiCategory;
  keywords?: string[];
}

export const EMOJI_CATEGORIES: readonly EmojiCategory[] = [
  'smileys',
  'gestures',
  'symbols',
  'objects',
  'nature',
];

const LOCALE_KEY = Symbol.for('@voidable/ui:emoji-locales');

function localeRegistry(): Map<string, Record<string, string>> {
  const g = globalThis as unknown as Record<symbol, Map<string, Record<string, string>> | undefined>;
  return (g[LOCALE_KEY] ??= new Map());
}

const normalise = (tag: string): string => tag.trim().replace(/_/g, '-').toLowerCase();

/**
 * Registers localized labels for emojis (keyed by emoji character, e.g. `{ '👍': 'Pouce levé' }`).
 * Stored on `globalThis` so multiple copies or module-federated builds share one registry.
 */
export function registerEmojiLocale(locale: string, labels: Record<string, string>): void {
  const r = localeRegistry();
  const tag = normalise(locale);
  r.set(tag, { ...r.get(tag), ...labels });
}

/** Returns the localized label for an emoji entry under `locale`, falling back to its English `label`. */
export function emojiLabel(entry: EmojiEntry, locale: string): string {
  const r = localeRegistry();
  const norm = normalise(locale);
  const parts = norm.split('-').filter(Boolean);
  for (let i = parts.length; i > 0; i--) {
    const candidate = parts.slice(0, i).join('-');
    const found = r.get(candidate)?.[entry.emoji];
    if (found) return found;
  }
  return entry.label;
}

/** Curated zero-dependency Unicode emoji catalog. */
export const EMOJI_CATALOG: readonly EmojiEntry[] = [
  // Smileys
  { emoji: '😀', label: 'Grinning face', category: 'smileys', keywords: ['smile', 'happy'] },
  { emoji: '😃', label: 'Grinning face with big eyes', category: 'smileys', keywords: ['happy', 'joy'] },
  { emoji: '😄', label: 'Grinning face with smiling eyes', category: 'smileys', keywords: ['happy', 'laugh'] },
  { emoji: '😁', label: 'Beaming face', category: 'smileys', keywords: ['grin', 'smile'] },
  { emoji: '😆', label: 'Grinning squinting face', category: 'smileys', keywords: ['laugh', 'haha'] },
  { emoji: '😅', label: 'Grinning face with sweat', category: 'smileys', keywords: ['phew', 'relief'] },
  { emoji: '🤣', label: 'Rolling on the floor laughing', category: 'smileys', keywords: ['rofl', 'lol'] },
  { emoji: '😂', label: 'Face with tears of joy', category: 'smileys', keywords: ['lol', 'cry', 'laugh'] },
  { emoji: '🙂', label: 'Slightly smiling face', category: 'smileys', keywords: ['smile'] },
  { emoji: '🙃', label: 'Upside-down face', category: 'smileys', keywords: ['silly'] },
  { emoji: '😉', label: 'Winking face', category: 'smileys', keywords: ['wink'] },
  { emoji: '😊', label: 'Smiling face with smiling eyes', category: 'smileys', keywords: ['blush', 'warm'] },
  { emoji: '😇', label: 'Smiling face with halo', category: 'smileys', keywords: ['angel', 'innocent'] },
  { emoji: '🥰', label: 'Smiling face with hearts', category: 'smileys', keywords: ['love', 'adore'] },
  { emoji: '😍', label: 'Smiling face with heart-eyes', category: 'smileys', keywords: ['love', 'crush'] },
  { emoji: '🤩', label: 'Star-struck', category: 'smileys', keywords: ['wow', 'excited'] },
  { emoji: '😘', label: 'Face blowing a kiss', category: 'smileys', keywords: ['kiss', 'love'] },
  { emoji: '😋', label: 'Face savoring food', category: 'smileys', keywords: ['yum', 'delicious'] },
  { emoji: '😛', label: 'Face with tongue', category: 'smileys', keywords: ['playful'] },
  { emoji: '😜', label: 'Winking face with tongue', category: 'smileys', keywords: ['joke', 'playful'] },
  { emoji: '🤪', label: 'Zany face', category: 'smileys', keywords: ['goofy', 'wild'] },
  { emoji: '🤨', label: 'Face with raised eyebrow', category: 'smileys', keywords: ['skeptical', 'hmm'] },
  { emoji: '🧐', label: 'Face with monocle', category: 'smileys', keywords: ['inspect', 'curious'] },
  { emoji: '🤓', label: 'Nerd face', category: 'smileys', keywords: ['geek', 'glasses'] },
  { emoji: '😎', label: 'Smiling face with sunglasses', category: 'smileys', keywords: ['cool'] },
  { emoji: '🥳', label: 'Partying face', category: 'smileys', keywords: ['celebrate', 'party'] },
  { emoji: '😏', label: 'Smirking face', category: 'smileys', keywords: ['smirk'] },
  { emoji: '😒', label: 'Unamused face', category: 'smileys', keywords: ['meh', 'bored'] },
  { emoji: '😞', label: 'Disappointed face', category: 'smileys', keywords: ['sad'] },
  { emoji: '😔', label: 'Pensive face', category: 'smileys', keywords: ['thoughtful', 'sad'] },
  { emoji: '😟', label: 'Worried face', category: 'smileys', keywords: ['concern'] },
  { emoji: '😕', label: 'Confused face', category: 'smileys', keywords: ['confused'] },
  { emoji: '🙁', label: 'Slightly frowning face', category: 'smileys', keywords: ['frown'] },
  { emoji: '😣', label: 'Persevering face', category: 'smileys', keywords: ['struggle'] },
  { emoji: '😖', label: 'Confounded face', category: 'smileys', keywords: ['frustrated'] },
  { emoji: '😫', label: 'Tired face', category: 'smileys', keywords: ['exhausted'] },
  { emoji: '😩', label: 'Weary face', category: 'smileys', keywords: ['weary'] },
  { emoji: '🥺', label: 'Pleading face', category: 'smileys', keywords: ['please'] },
  { emoji: '😢', label: 'Crying face', category: 'smileys', keywords: ['sad', 'tear'] },
  { emoji: '😭', label: 'Loudly crying face', category: 'smileys', keywords: ['sob', 'cry'] },
  { emoji: '😤', label: 'Face with steam from nose', category: 'smileys', keywords: ['triumph', 'annoyed'] },
  { emoji: '😠', label: 'Angry face', category: 'smileys', keywords: ['mad', 'angry'] },
  { emoji: '😡', label: 'Enraged face', category: 'smileys', keywords: ['angry'] },
  { emoji: '🤯', label: 'Exploding head', category: 'smileys', keywords: ['mindblown', 'wow'] },
  { emoji: '😳', label: 'Flushed face', category: 'smileys', keywords: ['surprised', 'embarrassed'] },
  { emoji: '🥵', label: 'Hot face', category: 'smileys', keywords: ['sweat', 'heat'] },
  { emoji: '🥶', label: 'Cold face', category: 'smileys', keywords: ['freezing'] },
  { emoji: '😱', label: 'Face screaming in fear', category: 'smileys', keywords: ['shock', 'omg'] },
  { emoji: '😨', label: 'Fearful face', category: 'smileys', keywords: ['scared'] },
  { emoji: '😰', label: 'Anxious face with sweat', category: 'smileys', keywords: ['nervous'] },
  { emoji: '🤗', label: 'Smiling face with open hands', category: 'smileys', keywords: ['hug'] },
  { emoji: '🤔', label: 'Thinking face', category: 'smileys', keywords: ['think', 'hmm'] },
  { emoji: '🤭', label: 'Face with hand over mouth', category: 'smileys', keywords: ['oops', 'giggle'] },
  { emoji: '🤫', label: 'Shushing face', category: 'smileys', keywords: ['quiet', 'shh'] },
  { emoji: '🤐', label: 'Zipper-mouth face', category: 'smileys', keywords: ['secret'] },
  { emoji: '😐', label: 'Neutral face', category: 'smileys', keywords: ['neutral'] },
  { emoji: '😑', label: 'Expressionless face', category: 'smileys', keywords: ['blank'] },
  { emoji: '😶', label: 'Face without mouth', category: 'smileys', keywords: ['speechless'] },
  { emoji: '🙄', label: 'Face with rolling eyes', category: 'smileys', keywords: ['eyeroll'] },
  { emoji: '😬', label: 'Grimacing face', category: 'smileys', keywords: ['awkward', 'yikes'] },
  { emoji: '😌', label: 'Relieved face', category: 'smileys', keywords: ['calm', 'relief'] },
  { emoji: '😴', label: 'Sleeping face', category: 'smileys', keywords: ['sleep', 'zzz'] },
  { emoji: '😪', label: 'Sleepy face', category: 'smileys', keywords: ['tired'] },
  { emoji: '🤢', label: 'Nauseated face', category: 'smileys', keywords: ['sick'] },
  { emoji: '🤧', label: 'Sneezing face', category: 'smileys', keywords: ['sneeze'] },
  { emoji: '🥴', label: 'Woozy face', category: 'smileys', keywords: ['dizzy'] },
  { emoji: '😵', label: 'Face with crossed-out eyes', category: 'smileys', keywords: ['dizzy'] },
  { emoji: '🤠', label: 'Cowboy hat face', category: 'smileys', keywords: ['yeehaw'] },
  { emoji: '🫠', label: 'Melting face', category: 'smileys', keywords: ['melt'] },
  { emoji: '🫡', label: 'Saluting face', category: 'smileys', keywords: ['salute', 'aye'] },
  { emoji: '🫣', label: 'Face with peeking eye', category: 'smileys', keywords: ['peek'] },
  { emoji: '🤖', label: 'Robot', category: 'smileys', keywords: ['bot', 'agent'] },
  { emoji: '👻', label: 'Ghost', category: 'smileys', keywords: ['boo'] },
  { emoji: '💀', label: 'Skull', category: 'smileys', keywords: ['dead', 'lol'] },
  { emoji: '👽', label: 'Alien', category: 'smileys', keywords: ['ufo'] },

  // Gestures
  { emoji: '👍', label: 'Thumbs up', category: 'gestures', keywords: ['like', 'ack', 'yes', 'approve', 'plus1'] },
  { emoji: '👎', label: 'Thumbs down', category: 'gestures', keywords: ['dislike', 'no'] },
  { emoji: '👌', label: 'OK hand', category: 'gestures', keywords: ['ok', 'perfect'] },
  { emoji: '✌️', label: 'Victory hand', category: 'gestures', keywords: ['peace'] },
  { emoji: '🤞', label: 'Crossed fingers', category: 'gestures', keywords: ['luck', 'hope'] },
  { emoji: '🤟', label: 'Love-you gesture', category: 'gestures', keywords: ['rock'] },
  { emoji: '🤘', label: 'Sign of the horns', category: 'gestures', keywords: ['rock'] },
  { emoji: '🤙', label: 'Call me hand', category: 'gestures', keywords: ['shaka'] },
  { emoji: '👋', label: 'Waving hand', category: 'gestures', keywords: ['hello', 'hi', 'bye'] },
  { emoji: '🤚', label: 'Raised back of hand', category: 'gestures', keywords: ['stop'] },
  { emoji: '🖐️', label: 'Hand with fingers splayed', category: 'gestures', keywords: ['five', 'hi'] },
  { emoji: '✋', label: 'Raised hand', category: 'gestures', keywords: ['stop', 'halt'] },
  { emoji: '👏', label: 'Clapping hands', category: 'gestures', keywords: ['clap', 'bravo', 'applause'] },
  { emoji: '🙌', label: 'Raising hands', category: 'gestures', keywords: ['hooray', 'celebrate'] },
  { emoji: '🫶', label: 'Heart hands', category: 'gestures', keywords: ['love', 'thanks'] },
  { emoji: '👐', label: 'Open hands', category: 'gestures', keywords: ['hug'] },
  { emoji: '🤝', label: 'Handshake', category: 'gestures', keywords: ['deal', 'agree'] },
  { emoji: '🙏', label: 'Folded hands', category: 'gestures', keywords: ['thanks', 'please', 'pray'] },
  { emoji: '✍️', label: 'Writing hand', category: 'gestures', keywords: ['write', 'note'] },
  { emoji: '💪', label: 'Flexed biceps', category: 'gestures', keywords: ['strong', 'muscle'] },
  { emoji: '☝️', label: 'Index pointing up', category: 'gestures', keywords: ['point', 'up'] },
  { emoji: '👆', label: 'Backhand index pointing up', category: 'gestures', keywords: ['up'] },
  { emoji: '👇', label: 'Backhand index pointing down', category: 'gestures', keywords: ['down'] },
  { emoji: '👈', label: 'Backhand index pointing left', category: 'gestures', keywords: ['left'] },
  { emoji: '👉', label: 'Backhand index pointing right', category: 'gestures', keywords: ['right'] },
  { emoji: '👀', label: 'Eyes', category: 'gestures', keywords: ['look', 'watch', 'review'] },
  { emoji: '👁️', label: 'Eye', category: 'gestures', keywords: ['see'] },
  { emoji: '🧠', label: 'Brain', category: 'gestures', keywords: ['smart', 'think'] },
  { emoji: '🙋', label: 'Person raising hand', category: 'gestures', keywords: ['question', 'volunteer'] },
  { emoji: '🤷', label: 'Person shrugging', category: 'gestures', keywords: ['shrug', 'idk'] },
  { emoji: '🤦', label: 'Person facepalming', category: 'gestures', keywords: ['facepalm', 'oops'] },
  { emoji: '🙇', label: 'Person bowing', category: 'gestures', keywords: ['sorry', 'thanks'] },

  // Symbols
  { emoji: '❤️', label: 'Red heart', category: 'symbols', keywords: ['love', 'heart'] },
  { emoji: '🧡', label: 'Orange heart', category: 'symbols', keywords: ['heart'] },
  { emoji: '💛', label: 'Yellow heart', category: 'symbols', keywords: ['heart'] },
  { emoji: '💚', label: 'Green heart', category: 'symbols', keywords: ['heart'] },
  { emoji: '💙', label: 'Blue heart', category: 'symbols', keywords: ['heart'] },
  { emoji: '💜', label: 'Purple heart', category: 'symbols', keywords: ['heart'] },
  { emoji: '🖤', label: 'Black heart', category: 'symbols', keywords: ['heart'] },
  { emoji: '🤍', label: 'White heart', category: 'symbols', keywords: ['heart'] },
  { emoji: '💔', label: 'Broken heart', category: 'symbols', keywords: ['sad'] },
  { emoji: '💖', label: 'Sparkling heart', category: 'symbols', keywords: ['love'] },
  { emoji: '💯', label: 'Hundred points', category: 'symbols', keywords: ['100', 'perfect'] },
  { emoji: '✅', label: 'Check mark button', category: 'symbols', keywords: ['done', 'yes', 'ok', 'pass'] },
  { emoji: '☑️', label: 'Check box with check', category: 'symbols', keywords: ['done'] },
  { emoji: '✔️', label: 'Check mark', category: 'symbols', keywords: ['yes'] },
  { emoji: '❌', label: 'Cross mark', category: 'symbols', keywords: ['no', 'fail', 'cancel'] },
  { emoji: '❎', label: 'Cross mark button', category: 'symbols', keywords: ['no'] },
  { emoji: '⚠️', label: 'Warning', category: 'symbols', keywords: ['alert', 'caution'] },
  { emoji: '🚨', label: 'Police car light', category: 'symbols', keywords: ['alert', 'urgent'] },
  { emoji: '❓', label: 'Red question mark', category: 'symbols', keywords: ['question'] },
  { emoji: '❗', label: 'Red exclamation mark', category: 'symbols', keywords: ['important'] },
  { emoji: '💬', label: 'Speech balloon', category: 'symbols', keywords: ['comment', 'chat'] },
  { emoji: '💭', label: 'Thought balloon', category: 'symbols', keywords: ['idea'] },
  { emoji: '🔔', label: 'Bell', category: 'symbols', keywords: ['notify', 'ping'] },
  { emoji: '🔕', label: 'Bell with slash', category: 'symbols', keywords: ['mute'] },
  { emoji: '⭐', label: 'Star', category: 'symbols', keywords: ['favorite', 'star'] },
  { emoji: '🌟', label: 'Glowing star', category: 'symbols', keywords: ['shine'] },
  { emoji: '✨', label: 'Sparkles', category: 'symbols', keywords: ['magic', 'clean', 'new'] },
  { emoji: '⚡', label: 'High voltage', category: 'symbols', keywords: ['fast', 'zap', 'lightning'] },
  { emoji: '🔥', label: 'Fire', category: 'symbols', keywords: ['hot', 'lit'] },
  { emoji: '💥', label: 'Collision', category: 'symbols', keywords: ['boom', 'crash'] },
  { emoji: '🎉', label: 'Party popper', category: 'symbols', keywords: ['tada', 'celebrate', 'ship'] },
  { emoji: '🎊', label: 'Confetti ball', category: 'symbols', keywords: ['party'] },
  { emoji: '🏆', label: 'Trophy', category: 'symbols', keywords: ['win', 'award'] },
  { emoji: '🥇', label: 'First place medal', category: 'symbols', keywords: ['gold', 'winner'] },
  { emoji: '🎯', label: 'Bullseye', category: 'symbols', keywords: ['target', 'goal'] },
  { emoji: '♻️', label: 'Recycling symbol', category: 'symbols', keywords: ['reuse'] },
  { emoji: '🔄', label: 'Counterclockwise arrows button', category: 'symbols', keywords: ['sync', 'refresh'] },
  { emoji: '➕', label: 'Plus', category: 'symbols', keywords: ['add'] },
  { emoji: '➖', label: 'Minus', category: 'symbols', keywords: ['remove'] },
  { emoji: '➡️', label: 'Right arrow', category: 'symbols', keywords: ['next'] },
  { emoji: '⬅️', label: 'Left arrow', category: 'symbols', keywords: ['back'] },
  { emoji: '⬆️', label: 'Up arrow', category: 'symbols', keywords: ['up'] },
  { emoji: '⬇️', label: 'Down arrow', category: 'symbols', keywords: ['down'] },
  { emoji: '🔴', label: 'Red circle', category: 'symbols', keywords: ['red', 'dot'] },
  { emoji: '🟡', label: 'Yellow circle', category: 'symbols', keywords: ['yellow'] },
  { emoji: '🟢', label: 'Green circle', category: 'symbols', keywords: ['green', 'online'] },
  { emoji: '🔵', label: 'Blue circle', category: 'symbols', keywords: ['blue'] },
  { emoji: '🟣', label: 'Purple circle', category: 'symbols', keywords: ['purple'] },

  // Objects
  { emoji: '🚀', label: 'Rocket', category: 'objects', keywords: ['launch', 'ship', 'deploy'] },
  { emoji: '🛸', label: 'Flying saucer', category: 'objects', keywords: ['ufo'] },
  { emoji: '💻', label: 'Laptop', category: 'objects', keywords: ['computer', 'code'] },
  { emoji: '🖥️', label: 'Desktop computer', category: 'objects', keywords: ['screen'] },
  { emoji: '⌨️', label: 'Keyboard', category: 'objects', keywords: ['type'] },
  { emoji: '📱', label: 'Mobile phone', category: 'objects', keywords: ['phone'] },
  { emoji: '⚙️', label: 'Gear', category: 'objects', keywords: ['settings', 'config'] },
  { emoji: '🔧', label: 'Wrench', category: 'objects', keywords: ['fix', 'tool'] },
  { emoji: '🔨', label: 'Hammer', category: 'objects', keywords: ['build'] },
  { emoji: '🛠️', label: 'Hammer and wrench', category: 'objects', keywords: ['tools', 'build'] },
  { emoji: '🧰', label: 'Toolbox', category: 'objects', keywords: ['tools'] },
  { emoji: '🧪', label: 'Test tube', category: 'objects', keywords: ['test', 'experiment'] },
  { emoji: '🔬', label: 'Microscope', category: 'objects', keywords: ['inspect', 'research'] },
  { emoji: '🔭', label: 'Telescope', category: 'objects', keywords: ['explore'] },
  { emoji: '📡', label: 'Satellite antenna', category: 'objects', keywords: ['signal'] },
  { emoji: '💡', label: 'Light bulb', category: 'objects', keywords: ['idea'] },
  { emoji: '🔦', label: 'Flashlight', category: 'objects', keywords: ['search'] },
  { emoji: '🔍', label: 'Magnifying glass tilted left', category: 'objects', keywords: ['search', 'find'] },
  { emoji: '📌', label: 'Pushpin', category: 'objects', keywords: ['pin'] },
  { emoji: '📎', label: 'Paperclip', category: 'objects', keywords: ['attach'] },
  { emoji: '📝', label: 'Memo', category: 'objects', keywords: ['note', 'write'] },
  { emoji: '📄', label: 'Page facing up', category: 'objects', keywords: ['doc', 'file'] },
  { emoji: '📁', label: 'File folder', category: 'objects', keywords: ['dir', 'folder'] },
  { emoji: '📦', label: 'Package', category: 'objects', keywords: ['release', 'npm', 'box'] },
  { emoji: '🏷️', label: 'Label', category: 'objects', keywords: ['tag'] },
  { emoji: '🔖', label: 'Bookmark', category: 'objects', keywords: ['save'] },
  { emoji: '🔒', label: 'Locked', category: 'objects', keywords: ['security', 'private'] },
  { emoji: '🔓', label: 'Unlocked', category: 'objects', keywords: ['open'] },
  { emoji: '🔑', label: 'Key', category: 'objects', keywords: ['auth', 'secret'] },
  { emoji: '🛡️', label: 'Shield', category: 'objects', keywords: ['protect', 'security'] },
  { emoji: '⏱️', label: 'Stopwatch', category: 'objects', keywords: ['timer', 'fast'] },
  { emoji: '⏳', label: 'Hourglass not done', category: 'objects', keywords: ['wait', 'pending'] },
  { emoji: '📅', label: 'Calendar', category: 'objects', keywords: ['date', 'schedule'] },
  { emoji: '📊', label: 'Bar chart', category: 'objects', keywords: ['metrics', 'stats'] },
  { emoji: '📈', label: 'Chart increasing', category: 'objects', keywords: ['growth', 'up'] },
  { emoji: '📉', label: 'Chart decreasing', category: 'objects', keywords: ['down'] },
  { emoji: '🐛', label: 'Bug', category: 'objects', keywords: ['issue', 'defect'] },
  { emoji: '🧹', label: 'Broom', category: 'objects', keywords: ['clean', 'prune'] },
  { emoji: '🗑️', label: 'Wastebasket', category: 'objects', keywords: ['delete', 'trash'] },
  { emoji: '☕', label: 'Hot beverage', category: 'objects', keywords: ['coffee', 'tea'] },
  { emoji: '🍕', label: 'Pizza', category: 'objects', keywords: ['food'] },

  // Nature
  { emoji: '🌞', label: 'Sun with face', category: 'nature', keywords: ['sun', 'day'] },
  { emoji: '☀️', label: 'Sun', category: 'nature', keywords: ['light', 'bright'] },
  { emoji: '🌙', label: 'Crescent moon', category: 'nature', keywords: ['night', 'dark'] },
  { emoji: '🌈', label: 'Rainbow', category: 'nature', keywords: ['color'] },
  { emoji: '☁️', label: 'Cloud', category: 'nature', keywords: ['weather'] },
  { emoji: '🌧️', label: 'Cloud with rain', category: 'nature', keywords: ['rain'] },
  { emoji: '❄️', label: 'Snowflake', category: 'nature', keywords: ['cold', 'freeze'] },
  { emoji: '🌊', label: 'Water wave', category: 'nature', keywords: ['ocean', 'flow'] },
  { emoji: '🌱', label: 'Seedling', category: 'nature', keywords: ['grow', 'new'] },
  { emoji: '🌿', label: 'Herb', category: 'nature', keywords: ['leaf', 'green'] },
  { emoji: '🍀', label: 'Four leaf clover', category: 'nature', keywords: ['luck'] },
  { emoji: '🌵', label: 'Cactus', category: 'nature', keywords: ['desert'] },
  { emoji: '🌲', label: 'Evergreen tree', category: 'nature', keywords: ['tree'] },
  { emoji: '🌸', label: 'Cherry blossom', category: 'nature', keywords: ['flower', 'spring'] },
  { emoji: '🌻', label: 'Sunflower', category: 'nature', keywords: ['flower'] },
  { emoji: '🐶', label: 'Dog face', category: 'nature', keywords: ['dog', 'puppy'] },
  { emoji: '🐱', label: 'Cat face', category: 'nature', keywords: ['cat', 'kitty'] },
  { emoji: '🦊', label: 'Fox', category: 'nature', keywords: ['animal'] },
  { emoji: '🐻', label: 'Bear', category: 'nature', keywords: ['animal'] },
  { emoji: '🦉', label: 'Owl', category: 'nature', keywords: ['bird', 'wise'] },
  { emoji: '🐝', label: 'Honeybee', category: 'nature', keywords: ['bee', 'busy'] },
  { emoji: '🦋', label: 'Butterfly', category: 'nature', keywords: ['fly'] },
  { emoji: '🐢', label: 'Turtle', category: 'nature', keywords: ['slow'] },
  { emoji: '🐙', label: 'Octopus', category: 'nature', keywords: ['sea'] },
  { emoji: '🦈', label: 'Shark', category: 'nature', keywords: ['fin', 'ocean'] },
];
