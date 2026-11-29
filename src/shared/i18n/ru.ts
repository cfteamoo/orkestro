// Russian UI strings. Same shape as en.ts (checked by TypeScript).

import type { Strings } from './index'

const plural = (n: number, one: string, few: string, many: string): string => {
  const m10 = n % 10
  const m100 = n % 100
  if (m10 === 1 && m100 !== 11) return one
  if (m10 >= 2 && m10 <= 4 && (m100 < 12 || m100 > 14)) return few
  return many
}

export const ru: Strings = {
  common: {
    ok: 'OK',
    cancel: 'Отмена',
    save: 'Сохранить',
    close: 'Закрыть',
    done: 'Готово',
    copy: 'Скопировать',
    copied: 'Скопировано',
    on: 'Вкл',
    off: 'Выкл',
    unnamed: 'Без имени',
    loading: 'Загрузка…',
    error: 'Ошибка',
    default: (v) => `По умолчанию (${v})`,
    resetToDefault: 'Сбросить к значению по умолчанию',
    download: 'Скачать',
    later: 'Позже'
  },

  plural,
  bytes: { b: 'Б', units: ['КБ', 'МБ', 'ГБ', 'ТБ'], decimal: ',' },

  menu: {
    about: 'Об Orkestro',
    checkUpdates: 'Проверить обновления…',
    settings: 'Настройки…',
    file: 'Файл',
    newRdp: 'Новое RDP-подключение',
    newSsh: 'Новое SSH-подключение',
    newFolder: 'Новая папка',
    importRdm: 'Импорт из Remote Desktop Manager…',
    exportRdm: 'Экспорт в Remote Desktop Manager…',
    edit: 'Правка',
    rename: 'Переименовать',
    delete: 'Удалить',
    view: 'Вид',
    toggleSidebar: 'Показать или скрыть боковую панель',
    github: 'Orkestro на GitHub',
    window: 'Окно',
    help: 'Справка',
    tools: 'Инструменты',
    sendCad: 'Отправить Ctrl+Alt+Del'
  },

  tools: {
    notRdp: 'Ctrl+Alt+Del: активная вкладка — не подключённая RDP-сессия',
    cadSent: 'Ctrl+Alt+Del отправлено'
  },

  tree: {
    open: 'Подключиться',
    openAnother: 'Подключиться ещё раз (новая сессия)',
    properties: 'Свойства…',
    copyUsername: 'Скопировать логин',
    copyPassword: 'Скопировать пароль',
    rename: 'Переименовать',
    duplicate: 'Дублировать',
    delete: 'Удалить',
    empty: ['Пока пусто.', '⌘N — новое RDP-подключение,', '⇧⌘N — новая папка.'],
    newFolderName: 'Новая папка',
    add: 'Добавить',
    addFolder: 'Папка',
    addRdp: 'RDP-подключение',
    addSsh: 'SSH-подключение',
    exportFolder: 'Экспорт в .rdm…',
    importFolder: 'Импорт из .rdm…',
    connected: 'Подключено',
    copySuffix: 'копия',
    confirmDeleteFolder: (name) => `Удалить папку «${name}»?`,
    confirmDeleteConnection: (name) => `Удалить подключение «${name}»?`,
    deleteInside: (n) => `\n\nВнутри ещё ${n} ${plural(n, 'элемент', 'элемента', 'элементов')} — они тоже удалятся.`
  },

  toolbar: {
    'new-rdp': 'Новое RDP-подключение',
    'new-ssh': 'Новое SSH-подключение',
    'new-folder': 'Новая папка',
    properties: 'Свойства',
    'copy-user': 'Скопировать логин',
    'copy-pass': 'Скопировать пароль',
    delete: 'Удалить',
    sort: 'Сортировка: A–Z / вручную',
    settings: 'Настройки',
    more: 'Ещё',
    resize: 'Потяните, чтобы изменить ширину'
  },

  toolbarShort: {
    'new-rdp': 'RDP',
    'new-ssh': 'SSH',
    'new-folder': 'Папка',
    properties: 'Свойства',
    'copy-user': 'Логин',
    'copy-pass': 'Пароль',
    delete: 'Удалить',
    sort: 'Порядок',
    settings: 'Настройки'
  },

  toast: {
    noUsername: 'Логин не задан',
    usernameCopied: 'Логин скопирован',
    passwordCopied: 'Пароль скопирован',
    noPassword: 'Пароль не сохранён',
    passwordCopyFailed: 'Не удалось скопировать пароль',
    empty: (what) => `${what}: пусто`,
    copiedWhat: (what) => `${what}: скопировано`
  },

  tabs: {
    copyUsername: 'Скопировать логин',
    copyPassword: 'Скопировать пароль',
    reconnect: 'Переподключить',
    info: 'Connection Info',
    close: 'Закрыть вкладку',
    connectionError: 'Ошибка подключения',
    vpnTitle: (name) => `VPN «${name}» подключён Orkestro — нажмите, чтобы отключить`,
    vpnConfirm: (name) => `Отключить VPN «${name}»?`
  },

  home: {
    search: 'Поиск по имени, адресу или логину',
    nothingFound: 'Ничего не найдено',
    noConnections: 'Подключений пока нет. ⌘N — создать.',
    total: (n) => `Подключений: ${n}`
  },

  session: {
    connectingTo: (host) => `Подключение к ${host}…`,
    theServer: 'серверу',
    vpnStep: (name) => `VPN «${name}»`,
    serverStep: (host) => `Сервер ${host}`,
    seconds: (n) => `${n} с`,
    failed: 'Не удалось подключиться',
    ended: 'Сессия завершена',
    reconnect: 'Переподключить',
    copyText: 'Скопировать текст',
    close: 'Закрыть'
  },

  prompt: {
    note: 'Данные нужны для входа и не сохраняются.',
    username: 'Пользователь',
    password: 'Пароль',
    connect: 'Подключиться'
  },

  app: {
    openFailed: 'Не удалось открыть файл подключений',
    updateAvailable: (v) => `Доступна версия ${v}`,
    openDownloadPage: 'Открыть страницу загрузки?',
    masterPassword: 'Мастер-пароль',
    unlock: 'Открыть',
    version: (v) => `Версия ${v}`
  },

  rdm: {
    importFailed: 'Импорт не удался',
    importDone: 'Импорт завершён',
    counts: (f, r, s) => `Папок: ${f}, RDP: ${r}, SSH: ${s}.`,
    passwordsImported: (n) => `Паролей перенесено: ${n}.`,
    passwordsFailed: (n) => `Паролей не удалось прочитать: ${n}.`,
    skipped: (name, type) => `Пропущено «${name}»: тип ${type} пока не поддерживается`,
    updated: (n) => `Подключений обновлено: ${n}.`,
    importTitle: 'Импорт из Remote Desktop Manager',
    fileInfo: (name, rdp, ssh) => `${name}: RDP ${rdp}, SSH ${ssh}`,
    where: 'Куда импортировать',
    root: 'В корень',
    what: 'Что импортировать',
    whatAll: 'Всё из файла',
    whatSelected: 'Отмеченные папки',
    importButton: 'Импортировать',
    exportTitle: 'Экспорт в Remote Desktop Manager',
    exportWhat: 'Что экспортировать',
    exportAll: 'Всё дерево',
    exportSelected: 'Отмеченные папки',
    exportButton: 'Экспортировать…',
    selectAll: 'Выбрать все',
    clearAll: 'Снять все',
    noFolders: 'Папок нет',
    exportFailed: 'Экспорт не удался',
    exportDone: 'Экспорт завершён',
    saved: (n) => `Файл сохранён. Паролей записано: ${n}.`,
    protectedFile:
      'Этот файл .rdm экспортирован из Remote Desktop Manager с паролем, а такие файлы Orkestro открыть не может. Экспортируйте в RDM ещё раз без пароля: пароли всё равно перенесутся.',
  },

  backup: {
    title: 'Бэкап',
    hint: 'Копии файла подключений. Пароли в них зашифрованы, как и в самом файле.',
    enabled: 'Делать бэкап',
    frequency: 'Как часто',
    frequencies: { daily: 'Раз в день', weekly: 'Раз в неделю', launch: 'При каждом запуске' },
    keep: 'Хранить',
    keepN: (n) => `Последние ${n}`,
    folder: 'Папка',
    now: 'Сделать бэкап сейчас',
    made: 'Бэкап сделан',
    list: 'Бэкапы',
    empty: 'Бэкапов пока нет',
    restore: 'Восстановить',
    restoreConfirm: (date) => `Восстановить бэкап от ${date}?\n\nТекущий файл подключений сначала сохранится отдельной копией.`,
    restored: 'Бэкап восстановлен',
    restoreFailed: 'Не удалось восстановить бэкап',
    kinds: { auto: 'Автоматический', manual: 'Вручную', restore: 'Перед восстановлением' },
    beforeVersion: (v) => `Перед версией ${v}`
  },

  settings: {
    title: 'Настройки',
    sections: {
      general: 'Общие',
      appearance: 'Внешний вид',
      list: 'Список подключений',
      rdp: 'RDP',
      terminal: 'Терминал',
      vpn: 'VPN',
      toolbar: 'Панель инструментов',
      security: 'Безопасность',
      updates: 'Обновления'
    },
    language: 'Язык',
    languageHint: 'Язык интерфейса.',
    theme: 'Тема',
    themes: { system: 'Как в системе', light: 'Светлая', dark: 'Тёмная' },
    icons: 'Иконки',
    iconsHint: 'Цвет и толщина иконок в списке подключений.',
    color: 'Цвет',
    systemColor: 'Системный',
    weight: 'Толщина',
    order: 'Порядок',
    orderHint: 'Вручную — перетаскиванием.',
    sortAz: 'A–Z (папки, RDP, SSH)',
    sortManual: 'Вручную',
    density: 'Интервал',
    compact: 'Плотный',
    regular: 'Обычный',
    text: 'Текст',
    textSize: 'Размер текста',
    fontWeight: 'Насыщенность',
    weights: { regular: 'Обычный', medium: 'Средний', semibold: 'Полужирный' },
    letterSpacing: 'Межбуквенный интервал',
    spacings: { normal: 'Обычный', tight: 'Плотнее', tighter: 'Ещё плотнее' },
    textRendering: 'Отрисовка текста',
    renderings: { macos: 'Как в macOS', thin: 'Тонкая' },
    rowHeight: 'Высота строки',
    iconSize: 'Размер иконок',
    iconColorMode: 'Цвет иконок',
    iconModes: { single: 'Один цвет', type: 'По типу' },
    toolbarSize: 'Размер',
    toolbarSizes: { small: 'Маленькая', medium: 'Средняя', large: 'Крупная' },
    toolbarLabels: 'Подписи под значками',
    toolbarButtons: 'Кнопки',
    contrast: 'Контраст текста',
    high: 'Высокий',
    normal: 'Обычный',
    graphics: 'Графика',
    graphicsHint:
      'Для серверов с полосами и «застывшими» кусками (например, Windows Server 2012 R2) — «Без H.264» или «Classic». Папка и подключение могут переопределить.',
    graphicsMode: 'Режим графики',
    gfx: { auto: 'Auto (GFX + H.264)', noh264: 'Без H.264 (GFX + RemoteFX)', classic: 'Classic (без GFX)' },
    retinaHint:
      'High DPI: сервер получает полное разрешение Retina и масштаб Windows — текст тонкий и резкий, как в приложениях Mac. Нагрузка на сеть выше (пикселей в 4 раза больше). Выключено: картинка чёткая, но крупнее.',
    windowsScale: 'Масштаб Windows',
    windowsScaleOff: 'Работает при включённом High DPI',
    windowsScaleHint: 'Для режима High DPI',
    performance: 'Производительность',
    performanceHint: 'Тип подключения LAN — иначе Windows игнорирует эти флаги. На подключении можно задать своё.',
    perf: {
      font: 'Сглаживание шрифтов',
      comp: 'Композиция рабочего стола',
      themes: 'Визуальные стили',
      wallpaper: 'Фон рабочего стола',
      menuanim: 'Анимация меню',
      fulldrag: 'Содержимое окна при перетаскивании'
    },
    modifiers: 'Клавиши-модификаторы',
    modifiersHint: 'Что отправляется на сервер. По умолчанию ⌘ работает как Ctrl (⌘C, ⌘V…). На подключении можно переопределить.',
    modNone: 'Ничего',
    scrolling: 'Прокрутка трекпадом',
    scrollingHint: 'Движение трекпада складывается в целые «щелчки» колеса, без разгона. Обычное колесо — один шаг на щелчок.',
    speed: 'Скорость',
    speeds: { slow: 'Медленно', normal: 'Нормально', fast: 'Быстро' },
    vpnHint: 'VPN задаётся у папки (Свойства папки). Здесь — что делать с VPN, который подняла программа.',
    vpnAfterLast: 'Отключать после последней сессии',
    vpnOnQuit: 'Отключать при выходе из Orkestro',
    terminalHint: 'Цвета терминала SSH. На отдельном подключении можно задать свой вариант в его свойствах.',
    termThemes: { app: 'Как тема программы', dark: 'Всегда тёмная', light: 'Всегда светлая' },
    toolbarHint: 'Какие кнопки показывать над списком и в каком порядке.',
    masterHint:
      'Пароли в файле зашифрованы всегда. Без мастер-пароля ключ хранится на этом Mac; с ним — файл можно открыть на другом Mac, зная пароль.',
    enabled: 'Включён',
    turnOff: 'Выключить',
    turnOn: 'Включить',
    password: 'Пароль',
    again: 'Ещё раз',
    tooShort: 'Слишком короткий пароль',
    mismatch: 'Пароли не совпадают',
    masterOn: 'Мастер-пароль включён. Он будет спрошен при следующем запуске.',
    masterOffConfirm: 'Выключить мастер-пароль? Файл будет открываться без пароля на этом Mac.',
    masterOff: 'Мастер-пароль выключен.',
    vaultFile: 'Файл подключений',
    location: 'Расположение',
    showInFinder: 'Показать в Finder',
    updatesHint: 'Новые версии публикуются в GitHub Releases. Установка — скачать .dmg и перетащить в Программы.',
    checkOnLaunch: 'Проверять при запуске',
    checkNow: 'Проверить сейчас',
    check: 'Проверить',
    checkFailed: 'Не удалось проверить',
    upToDate: 'У вас последняя версия'
  },

  conn: {
    newRdp: 'Новое RDP-подключение',
    newSsh: 'Новое SSH-подключение',
    tabs: { general: 'Общие', login: 'Вход', display: 'Дисплей', keyboard: 'Клавиатура', vpn: 'VPN' },
    name: 'Имя',
    namePlaceholder: 'По адресу',
    address: 'Адрес',
    addressHint: 'Имя компьютера или IP',
    copyAddress: 'Скопировать адрес',
    addressWhat: 'Адрес',
    port: 'Порт',
    termTheme: 'Тема терминала',
    loginHint: 'Если логин или пароль не заданы, Orkestro спросит их при подключении.',
    user: 'Пользователь',
    userPlaceholderRdp: 'DOMAIN\\user или user',
    copyUser: 'Скопировать пользователя',
    userWhat: 'Пользователь',
    domain: 'Домен',
    domainHint: 'Или пишите DOMAIN\\user',
    password: 'Пароль',
    pwWillDelete: 'Будет удалён при сохранении',
    pwSaved: 'Сохранён (зашифрован)',
    pwNotSaved: 'Не сохранён',
    showPw: 'Показать пароль',
    hidePw: 'Скрыть пароль',
    copyPw: 'Скопировать пароль',
    pwWhat: 'Пароль',
    keyboardHint: 'Что отправляется на сервер при нажатии клавиш-модификаторов Mac.',
    vpnHint:
      'Перед подключением Orkestro поднимет этот VPN и дождётся соединения. VPN задаётся у папки; здесь можно отказаться от него или выбрать другой.',
    vpnFolder: (name) => `Как у папки (${name ?? 'нет'})`,
    vpnNone: 'Без VPN',
    vpnCustom: 'Другой VPN',
    vpnService: 'Служба VPN',
    noVpns: 'В Системных настройках нет VPN',
    choose: 'Выберите…',
    notFound: (name) => `${name} (не найден)`
  },

  folder: {
    rdpHint: 'Для подключений внутри папки и во вложенных папках, если у них не задано своё.',
    vpnHint: 'Подключения в этой папке сначала поднимают этот VPN и ждут соединения. Подключение может обойтись без VPN или выбрать другой.'
  },

  info: {
    title: (name) => `Connection info — ${name}`,
    server: 'Сервер',
    serverScreen: 'Экран сервера',
    window: 'Окно (CSS px)',
    scale: 'Масштаб',
    pixelExact: '1:1 (пиксель в пиксель)',
    fitted: (p) => `${p}% (вписано)`,
    highDpiOn: (s) => `вкл, масштаб Windows ${s}%`,
    sentScale: 'Масштаб на сервере (отправлено)',
    graphicsMode: 'Режим графики',
    fromDefault: ' — по умолчанию',
    fromFolder: ' — от папки',
    pipeline: 'Графический конвейер',
    h264: 'H.264 предложен',
    connType: 'Тип подключения',
    retried: ' (повтор с auto-detect)',
    perfFlags: 'Флаги производительности (отправлено)',
    composition: 'Композиция',
    dragContents: 'Окно при перетаскивании',
    colorDepth: 'Глубина цвета',
    bits: (n) => `${n} бит`,
    yes: 'вкл',
    no: 'выкл'
  },

  files: {
    copiedOnServer: (label) => `На сервере скопировано: ${label}`,
    bigSet: (size, limit) => `${size} — больше ${limit}, скачать?`,
    notNeeded: 'Не нужно',
    downloading: (label) => `Загрузка с сервера: ${label}`,
    uploading: (label) => `Отправка на сервер: ${label}`,
    progress: (done, total) => `${done} из ${total}`,
    perSecond: (s) => `${s}/с`,
    downloaded: (label) => `Скачано: ${label}`,
    pasteInFinder: 'Файлы в буфере обмена — вставьте в Finder (⌘V)',
    sent: (label) => `Отправлено на сервер: ${label}`,
    failed: 'Передача файлов не удалась',
    items: (n) => `${n} ${plural(n, 'элемент', 'элемента', 'элементов')}`,
    filesCount: (n) => `${n} ${plural(n, 'файл', 'файла', 'файлов')}`,
    errors: {
      'server-changed': 'Буфер обмена на сервере изменился — загрузка остановлена',
      'list-unreadable': 'Не удалось прочитать список файлов с сервера',
      'request-failed': 'Не удалось запросить файл у сервера',
      'create-failed': 'Не удалось создать файл во временной папке',
      'server-refused': 'Сервер не отдал файл',
      'write-failed': 'Не удалось записать файл (нет места?)',
      'temp-folder': 'Не удалось создать временную папку',
      'not-downloaded': 'Файлы не скачались',
      'clipboard-failed': 'Не удалось положить файлы в буфер'
    }
  },

  vpn: {
    notFound: (name) => `VPN «${name}» не найден в Системных настройках`,
    switch: 'Переключить',
    switchQuestion: (name) => `Переключить VPN на «${name}»?`,
    switchDetail: (other, n) => `Сейчас подключён «${other}». Открытые через него сессии (${n}) потеряют связь.`,
    switchCanceled: 'Подключение отменено: VPN не переключён',
    timeout: (name, s) => `VPN «${name}» не подключился за ${s} с`
  },

  main: {
    windowClosed: 'окно закрыто',
    connectionNotFound: 'подключение не найдено',
    needUser: 'нужен пользователь',
    decryptFailed: 'не удалось расшифровать пароль',
    wrongPassword: 'Неверный пароль',
    helperStartFailed: (m) => `Не удалось запустить RDP-модуль: ${m}`,
    helperExited: (code) => `RDP-модуль завершился (код ${code})`,
    importTitle: 'Импорт из Remote Desktop Manager',
    exportTitle: 'Экспорт в Remote Desktop Manager'
  },

  vault: {
    wrongMaster: 'неверный мастер-пароль',
    noKey:
      'не найден ключ шифрования для этого файла. Если файл перенесён с другого Mac, включите на старом Mac мастер-пароль и перенесите файл снова.',
    masterNotOn: 'мастер-пароль не включён',
    notOpen: 'хранилище не открыто',
    locked: 'хранилище заблокировано',
    damagedJson: 'файл повреждён: не читается как JSON',
    damagedObject: 'файл повреждён: не объект',
    notOrkestro: 'это не файл Orkestro',
    noSchema: 'нет версии схемы',
    newerSchema: (n) => `файл сделан более новой версией Orkestro (схема ${n}), обновите программу`
  },

  updates: {
    noReleases: 'Релизы не найдены (репозиторий приватный или релизов ещё нет).',
    githubStatus: (s) => `GitHub ответил ${s}`,
    noConnection: (m) => `Нет связи с GitHub: ${m}`
  }
}
