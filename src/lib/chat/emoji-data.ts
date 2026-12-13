export type EmojiEntry = {
  char: string;
  name: string;
  keywords: string;
};

// Compact local set: no network, no heavy dependency. `name` is English,
// `keywords` contains Russian synonyms and extra search terms.
const RAW = `
😀|grinning|улыбка радость
😃|smiley|улыбка радость
😄|smile|улыбка смех
😁|grin|ухмылка улыбка
😆|laughing|смех хохот
😅|sweat smile|пот нервный смех
🤣|rofl|катаюсь смех
😂|joy|слёзы смех
🙂|slight smile|легкая улыбка
🙃|upside down|перевернутая улыбка
😉|wink|подмигивание
😊|blush|смущение румянец
😇|innocent|ангел невинность
🥰|hearts|любовь влюблен
😍|heart eyes|влюблен глаза сердце
🤩|star struck|звезды восхищение
😘|kiss|поцелуй
😗|kissing|поцелуй
😚|kissing closed|поцелуй
😙|kissing smiling|поцелуй
🥲|smiling tear|слеза улыбка
😋|yum|вкусно
😛|tongue|язык
😜|wink tongue|подмигивание язык
🤪|zany|сумасшедший
😝|squint tongue|язык
🤑|money mouth|деньги
🤗|hug|обнимаю объятия
🤭|hand over mouth|ой удивление
🤫|shush|тихо молчу
🤔|thinking|думаю размышляю
🤐|zipper mouth|молчу
🤨|raised eyebrow|бровь скепсис
😐|neutral|нейтральный
😑|expressionless|без эмоций
😶|no mouth|без рта
😏|smirk|ухмылка
😒|unamused|недоволен
🙄|roll eyes|закатил глаза
😬|grimace|гримаса
🤥|lying|врун
😌|relieved|облегчение
😔|pensive|задумчивый грусть
😪|sleepy|сонный
🤤|drool|слюна
😴|sleeping|спит сон
😷|mask|маска
🤒|sick|болею
🤕|hurt|травма
🤢|nausea|тошнит
🤮|vomit|рвота
🤧|sneeze|чихаю
🥵|hot|жарко
🥶|cold|холодно
🥴|woozy|головокружение
😵|dizzy|голова кругом
🤯|exploding head|взрыв мозга
🤠|cowboy|ковбой
🥳|party|праздник вечеринка
🥺|pleading|умоляю
😎|sunglasses|крутой очки
🤓|nerd|ботаник
🧐|monocle|пенсне
😕|confused|смущен
😟|worried|обеспокоен
🙁|slight frown|грусть
☹️|frowning|недоволен
😮|surprised|удивлен
😯|hushed|тихий шок
😲|astonished|изумлен
😳|flushed|смущен
😞|disappointed|разочарован
😣|persevering|терплю
😖|confounded|расстроен
😫|tired|устал
😩|weary|измучен
🥱|yawn|зеваю
😤|triumph|недовольство
😡|angry|злой
😠|rage|ярость
🤬|cursing|ругаюсь
😈|smiling imp|дьявол
👿|imp|злой дьявол
💀|skull|череп
💩|poop|какашка
🤡|clown|клоун
👻|ghost|призрак
👽|alien|инопланетянин
🤖|robot|робот
😺|smiley cat|кот
😸|grinning cat|кот
😹|joy cat|кот смех
😻|heart eyes cat|кот любовь
😼|smirk cat|кот
😽|kissing cat|кот поцелуй
🙀|weary cat|кот шок
😿|crying cat|кот плачет
😾|pouting cat|кот недоволен
👋|wave|привет пока рука
🤚|raised back|рука
🖐️|hand|рука
✋|raised hand|рука стоп
🖖|vulcan|приветствие
👌|ok|окей
🤌|pinch|щипок
🤏|pinched|мало
✌️|victory|победа мир
🤞|crossed fingers|удача
🤟|love you|люблю
🤘|horns|рок
👈|point left|налево
👉|point right|направо
👆|point up|вверх
👇|point down|вниз
👍|thumbs up|класс палец вверх
👎|thumbs down|плохо палец вниз
👊|fist|кулак
✊|raised fist|кулак
👏|clap|аплодисменты
🙌|raised hands|ура руки
👐|open hands|руки
🤝|handshake|рукопожатие
🙏|pray|спасибо пожалуйста
💪|muscle|сила мышца
🦾|mechanical arm|протез
👀|eyes|глаза смотрю
❤️|red heart|сердце любовь
🧡|orange heart|сердце
💛|yellow heart|сердце
💚|green heart|сердце
💙|blue heart|сердце
💜|purple heart|сердце
🖤|black heart|сердце
🤍|white heart|сердце
🤎|brown heart|сердце
💔|broken heart|разбитое сердце
❣️|heart exclamation|сердце
💕|two hearts|сердца любовь
💞|revolving hearts|сердца
💓|heartbeat|сердце стук
💗|growing heart|сердце
💖|sparkling heart|сердце
💘|cupid|сердце стрела
💝|gift heart|сердце подарок
💟|heart decoration|сердце
🐶|dog|собака пес
🐱|cat|кот кошка
🐭|mouse|мышь
🐹|hamster|хомяк
🐰|rabbit|кролик заяц
🦊|fox|лиса
🐻|bear|медведь
🐼|panda|панда
🐨|koala|коала
🐯|tiger|тигр
🦁|lion|лев
🐮|cow|корова
🐷|pig|свинья
🐸|frog|жаба лягушка
🐵|monkey|обезьяна
🐔|chicken|курица
🐧|penguin|пингвин
🐦|bird|птица
🦆|duck|утка
🦉|owl|сова
🦇|bat|летучая мышь
🐺|wolf|волк
🐗|boar|кабан
🐴|horse|лошадь
🦄|unicorn|единорог
🐝|bee|пчела
🦋|butterfly|бабочка
🐌|snail|улитка
🐞|ladybug|божья коровка
🐢|turtle|черепаха
🐍|snake|змея
🐙|octopus|осьминог
🦀|crab|краб
🐬|dolphin|дельфин
🐳|whale|кит
🦈|shark|акула
🐊|crocodile|крокодил
🦓|zebra|зебра
🦒|giraffe|жираф
🦜|parrot|попугай жако
🦔|hedgehog|еж
🦥|sloth|ленивец
🦦|otter|выдра
🦩|flamingo|фламинго
🦚|peacock|павлин
🍎|apple|яблоко
🍊|orange|апельсин
🍋|lemon|лимон
🍌|banana|банан
🍉|watermelon|арбуз
🍇|grapes|виноград
🍓|strawberry|клубника
🍒|cherry|вишня
🍑|peach|персик
🍍|pineapple|ананас
🥝|kiwi|киви
🍅|tomato|помидор
🥑|avocado|авокадо
🥦|broccoli|брокколи
🥕|carrot|морковь
🌽|corn|кукуруза
🍞|bread|хлеб
🧀|cheese|сыр
🍕|pizza|пицца
🍔|burger|бургер
🍟|fries|картошка фри
🌮|taco|тако
🍣|sushi|суши
🍜|noodles|лапша
🍝|pasta|паста
🍰|cake|торт
🍪|cookie|печенье
🍫|chocolate|шоколад
☕|coffee|кофе
🍵|tea|чай
🍺|beer|пиво
🍷|wine|вино
🥂|champagne|шампанское
⚽|soccer|футбол
🏀|basketball|баскетбол
🏈|football|американский футбол
🎾|tennis|теннис
🏐|volleyball|волейбол
🎱|pool|бильярд
🏓|ping pong|настольный теннис
🏸|badminton|бадминтон
🥊|boxing|бокс
🛹|skateboard|скейт
🎮|gamepad|игра геймпад
🎲|dice|кубик
🎯|target|цель дартс
🎸|guitar|гитара
🎹|piano|пианино
🎺|trumpet|труба
🎻|violin|скрипка
🥁|drum|барабан
🎤|microphone|микрофон
🎧|headphones|наушники
🎬|movie|кино
📷|camera|камера
🎨|art|искусство палитра
✏️|pencil|карандаш
🚗|car|машина
🚕|taxi|такси
🚌|bus|автобус
🏎️|race car|гонка
🚓|police|полиция
🚑|ambulance|скорая
🚒|fire truck|пожарная
🚲|bike|велосипед
🛴|scooter|самокат
🚂|train|поезд
✈️|plane|самолет
🚀|rocket|ракета
🛸|ufo|нло
🚁|helicopter|вертолет
⛵|sailboat|лодка парус
🏝️|island|остров
🏔️|mountain|гора
🌋|volcano|вулкан
🌈|rainbow|радуга
☀️|sun|солнце
🌙|moon|луна
⭐|star|звезда
🔥|fire|огонь
❄️|snow|снег
💧|drop|капля
🌊|wave|волна
💻|laptop|ноутбук
🖥️|desktop|компьютер
⌨️|keyboard|клавиатура
🖱️|mouse|мышь
💾|floppy|дискета
📱|phone|телефон
☎️|telephone|телефон
📞|phone receiver|телефон
🔋|battery|батарея
🔌|plug|вилка
💡|bulb|идея лампа
🔦|flashlight|фонарь
🔧|wrench|ключ инструмент
🔨|hammer|молоток
🛠️|tools|инструменты
⚙️|gear|шестеренка настройки
🧲|magnet|магнит
🔍|search|поиск
📚|books|книги
📖|book|книга
📝|memo|заметка
📌|pin|кнопка
📎|paperclip|скрепка
✂️|scissors|ножницы
🔒|lock|замок
🔓|unlock|открыто
🔑|key|ключ
🛡️|shield|щит
🧪|test tube|пробирка
🧬|dna|днк
✅|check|галочка готово
❌|cross|крест нет
⚠️|warning|внимание
❓|question|вопрос
❗|exclamation|восклицание
💯|hundred|сто
✨|sparkles|искры блеск
🎉|tada|праздник
🎊|confetti|конфетти
💤|zzz|сон
💢|anger|злость
💥|boom|взрыв
💫|dizzy|звезды
🕐|clock|часы
⏰|alarm|будильник
⏳|hourglass|песочные часы
📅|calendar|календарь
📍|pin location|место
🏁|flag|флаг финиш
🚩|flag red|флаг
`;

export const EMOJI: EmojiEntry[] = RAW.trim()
  .split("\n")
  .filter(Boolean)
  .map((line) => {
    const [char, name, keywords = ""] = line.split("|");
    return { char, name, keywords };
  });

export function searchEmoji(query: string): EmojiEntry[] {
  const normalized = query.trim().toLowerCase();
  if (!normalized) return EMOJI;
  return EMOJI.filter((entry) =>
    `${entry.name} ${entry.keywords}`.toLowerCase().includes(normalized),
  );
}
