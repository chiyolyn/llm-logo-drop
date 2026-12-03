export type Language = 'zh-CN' | 'zh-TW' | 'en' | 'ja';

const STORAGE_KEY = 'llm-logo-drop-language';
const languages: Language[] = ['zh-CN', 'zh-TW', 'en', 'ja'];

const dictionary: Record<Language, Record<string, string>> = {
  'zh-CN': {
    pageTitle: '合成大模型 · LLM Logo Drop',
    clampPageTitle: '机械夹爪版 · LLM Logo Drop',
    reviewPageTitle: 'Logo 碰撞体审核',
    sandboxPageTitle: 'Logo 物理测试场 · LLM Logo Drop',
    language: '界面语言',
    background: '背景',
    backgroundDefault: '默认背景',
    backgroundLine: '线稿背景',
    backgroundWatercolor: '水彩背景',
    randomMode: '随机轮换',
    debugToggle: '碰撞体',
    muteOn: '声音：开',
    muteOff: '声音：关',
    restart: '重新开始',
    score: '实验进度 / SCORE',
    best: '最高',
    drops: '{count} 次投下',
    pieces: '{count} 个模型',
    instructionDrop: '移动鼠标选择管口位置，点击投下。',
    instructionClamp: '移动夹爪选择位置，点击松开夹爪。',
    instructionMerge: '相同图形会合成下一级。越过容量警戒线即结束。',
    instructionKeyboard: '键盘：← → 移动，空格投下，R 重开。',
    debugLevel: '调试等级',
    clearData: '清除测试数据',
    debugHint: '开启 `?debug=1` 后可指定当前等级。按 H 切换碰撞体。',
    capacityLine: '容量警戒线',
    next: '下一个',
    nextLoading: '装载中',
    chainTitle: '合成序列',
    levelCount: '11 级',
    chainNote: '拖动图标调整顺序，确认后重开并改变大小。',
    chainReorderConfirm: '调整合成顺序会清空当前盘面，并按新等级改变 Logo 大小。确定保存顺序并重新开始吗？',
    statusLoading: '正在装载实验样本…',
    entryTitle: '合成大模型',
    entrySubtitle: '让每一份样本，在碰撞中释放更大的可能。',
    entryLoading: '正在准备样本…',
    entryStart: '开始实验',
    entryLoadFailed: '装载失败，请刷新重试',
    loadingError: '资源装载失败',
    gameComplete: '实验完成',
    finalScore: '得分',
    finalLevel: '最高合成等级',
    gameOverRestart: '再做一次实验',
    gameOverClose: '关闭结算并查看最终盘面',
    restartConfirm: '确定清空当前盘面并重新开始吗？',
    currentStatus: '当前：{name} · {count} 个模型在容器中',
    debugStatus: '调试模式：可指定等级；按 H 切换碰撞体。',
    canvasLabel: '移动鼠标或手指瞄准，点击或松手投下模型',
    canvasClampLabel: '移动夹爪瞄准，点击或松手投下模型',
    gameOverReason: '{name} 越线：顶部 {top}，警戒线 {limit}，中心 ({x}, {y})',
    missingCollider: '缺少 {id} 的碰撞体',
    canvasError: '浏览器无法创建 Canvas 2D 上下文',
    colliderLoadError: '无法加载碰撞体：{status}',
    logoLoadTimeout: 'Logo 加载超时：{name}',
    logoLoadFailed: 'Logo 加载失败：{name}',
    reviewIntro: '粗红线为真实外框，细浅线为内部凸块分割；蓝点为质心。审核记录保存在本机。',
    reviewProgress: '{reviewed} / {total} 已审核',
    colliderStats: '{parts} 个凸块 · {vertices} 个顶点 · 外扩 {padding}px',
    openGaps: '开放间隙已闭合',
    notReviewed: '未审核',
    approved: '通过',
    needsWork: '需修改',
    overlay: '叠加',
    original: '原图',
    lines: '红线',
    reviewAria: '{name} 碰撞体叠加图',
    sandboxSubtitle: '独立测试页 · 不读写主线存档 · 相同 Logo 只碰撞，不自动合成',
    size: '尺寸',
    sizeLevel: '{level} 级',
    collidersOn: '碰撞框：开',
    collidersOff: '碰撞框：关',
    pause: '暂停',
    resume: '继续',
    clear: '清空',
    capacityReference: '容量线（仅参考）',
    sandboxStatus: '{name} · {count} 个物体 · {state}',
    sandboxPlaying: '点击池子投下',
    sandboxPaused: '已暂停',
    libraryLabel: '全部 Logo',
    clampBrand: '机械夹爪测试版',
  },
  'zh-TW': {
    pageTitle: '合成大模型 · LLM Logo Drop',
    clampPageTitle: '機械夾爪版 · LLM Logo Drop',
    reviewPageTitle: 'Logo 碰撞體審核',
    sandboxPageTitle: 'Logo 物理測試場 · LLM Logo Drop',
    language: '介面語言',
    background: '背景',
    backgroundDefault: '預設背景',
    backgroundLine: '線稿背景',
    backgroundWatercolor: '水彩背景',
    randomMode: '隨機輪換',
    debugToggle: '碰撞體',
    muteOn: '聲音：開',
    muteOff: '聲音：關',
    restart: '重新開始',
    score: '實驗進度 / SCORE',
    best: '最高',
    drops: '{count} 次投下',
    pieces: '{count} 個模型',
    instructionDrop: '移動滑鼠選擇管口位置，點擊投下。',
    instructionClamp: '移動夾爪選擇位置，點擊鬆開夾爪。',
    instructionMerge: '相同圖形會合成下一級。越過容量警戒線即結束。',
    instructionKeyboard: '鍵盤：← → 移動，空白鍵投下，R 重開。',
    debugLevel: '除錯等級',
    clearData: '清除測試資料',
    debugHint: '開啟 `?debug=1` 後可指定目前等級。按 H 切換碰撞體。',
    capacityLine: '容量警戒線',
    next: '下一個',
    nextLoading: '載入中',
    chainTitle: '合成序列',
    levelCount: '11 級',
    chainNote: '拖動圖示調整順序，確認後重開並改變大小。',
    chainReorderConfirm: '調整合成順序會清空目前盤面，並按新等級改變 Logo 大小。確定儲存順序並重新開始嗎？',
    statusLoading: '正在載入實驗樣本…',
    entryTitle: '合成大模型',
    entrySubtitle: '讓每一份樣本，在碰撞中釋放更大的可能。',
    entryLoading: '正在準備樣本…',
    entryStart: '開始實驗',
    entryLoadFailed: '載入失敗，請重新整理',
    loadingError: '資源載入失敗',
    gameComplete: '實驗完成',
    finalScore: '得分',
    finalLevel: '最高合成等級',
    gameOverRestart: '再做一次實驗',
    gameOverClose: '關閉結算並查看最終盤面',
    restartConfirm: '確定清空目前盤面並重新開始嗎？',
    currentStatus: '目前：{name} · {count} 個模型在容器中',
    debugStatus: '除錯模式：可指定等級；按 H 切換碰撞體。',
    canvasLabel: '移動滑鼠或手指瞄準，點擊或鬆手投下模型',
    canvasClampLabel: '移動夾爪瞄準，點擊或鬆手投下模型',
    gameOverReason: '{name} 越線：頂部 {top}，警戒線 {limit}，中心 ({x}, {y})',
    missingCollider: '缺少 {id} 的碰撞體',
    canvasError: '瀏覽器無法建立 Canvas 2D 上下文',
    colliderLoadError: '無法載入碰撞體：{status}',
    logoLoadTimeout: 'Logo 載入逾時：{name}',
    logoLoadFailed: 'Logo 載入失敗：{name}',
    reviewIntro: '粗紅線為真實外框，細淺線為內部凸塊分割；藍點為質心。審核記錄保存在本機。',
    reviewProgress: '{reviewed} / {total} 已審核',
    colliderStats: '{parts} 個凸塊 · {vertices} 個頂點 · 外擴 {padding}px',
    openGaps: '開放間隙已閉合',
    notReviewed: '未審核',
    approved: '通過',
    needsWork: '需修改',
    overlay: '疊加',
    original: '原圖',
    lines: '紅線',
    reviewAria: '{name} 碰撞體疊加圖',
    sandboxSubtitle: '獨立測試頁 · 不讀寫主線存檔 · 相同 Logo 只碰撞，不自動合成',
    size: '尺寸',
    sizeLevel: '{level} 級',
    collidersOn: '碰撞框：開',
    collidersOff: '碰撞框：關',
    pause: '暫停',
    resume: '繼續',
    clear: '清空',
    capacityReference: '容量線（僅參考）',
    sandboxStatus: '{name} · {count} 個物體 · {state}',
    sandboxPlaying: '點擊池子投下',
    sandboxPaused: '已暫停',
    libraryLabel: '全部 Logo',
    clampBrand: '機械夾爪測試版',
  },
  en: {
    pageTitle: 'LLM Logo Drop',
    clampPageTitle: 'Mechanical Clamp · LLM Logo Drop',
    reviewPageTitle: 'Logo Collider Review',
    sandboxPageTitle: 'Logo Physics Sandbox · LLM Logo Drop',
    language: 'Language',
    background: 'Background',
    backgroundDefault: 'Default background',
    backgroundLine: 'Line art background',
    backgroundWatercolor: 'Watercolor background',
    randomMode: 'Random rotation',
    debugToggle: 'Colliders',
    muteOn: 'Sound: on',
    muteOff: 'Sound: off',
    restart: 'Restart',
    score: 'PROGRESS / SCORE',
    best: 'Best',
    drops: '{count} drops',
    pieces: '{count} models',
    instructionDrop: 'Move the pointer to aim, then click to drop.',
    instructionClamp: 'Move the clamp to aim, then click to release.',
    instructionMerge: 'Matching logos merge into the next level. Crossing the capacity line ends the run.',
    instructionKeyboard: 'Keyboard: ← → to move, Space to drop, R to restart.',
    debugLevel: 'Debug level',
    clearData: 'Clear test data',
    debugHint: 'Use `?debug=1` to choose a level. Press H to toggle colliders.',
    capacityLine: 'Capacity line',
    next: 'NEXT',
    nextLoading: 'Loading',
    chainTitle: 'Merge chain',
    levelCount: '11 levels',
    chainNote: 'Drag to reorder. Confirm to restart and apply new sizes.',
    chainReorderConfirm: 'Changing the merge order clears the current board and resizes logos for their new levels. Save this order and restart?',
    statusLoading: 'Loading samples…',
    entryTitle: 'LLM Logo Drop',
    entrySubtitle: 'Let every sample unlock new possibilities through collision.',
    entryLoading: 'Preparing samples…',
    entryStart: 'Start experiment',
    entryLoadFailed: 'Loading failed. Refresh to retry',
    loadingError: 'Failed to load resources',
    gameComplete: 'Experiment complete',
    finalScore: 'Score',
    finalLevel: 'Highest merge level',
    gameOverRestart: 'Run another experiment',
    gameOverClose: 'Close results and view the final board',
    restartConfirm: 'Clear the current board and start over?',
    currentStatus: 'Current: {name} · {count} models in the vessel',
    debugStatus: 'Debug mode: choose a level and press H to toggle colliders.',
    canvasLabel: 'Move to aim, then click or release to drop a model',
    canvasClampLabel: 'Move the clamp to aim, then click or release to drop',
    gameOverReason: '{name} crossed the line: top {top}, limit {limit}, center ({x}, {y})',
    missingCollider: 'Missing collider for {id}',
    canvasError: 'This browser cannot create a Canvas 2D context',
    colliderLoadError: 'Unable to load colliders: {status}',
    logoLoadTimeout: 'Logo loading timed out: {name}',
    logoLoadFailed: 'Unable to load logo: {name}',
    reviewIntro: 'Thick red lines are the outer bounds; thin lines are internal convex parts. The blue dot is the center of mass. Reviews are stored locally.',
    reviewProgress: '{reviewed} / {total} reviewed',
    colliderStats: '{parts} convex parts · {vertices} vertices · {padding}px padding',
    openGaps: 'Open gaps closed',
    notReviewed: 'Not reviewed',
    approved: 'Approved',
    needsWork: 'Needs work',
    overlay: 'Overlay',
    original: 'Original',
    lines: 'Outlines',
    reviewAria: '{name} collider overlay',
    sandboxSubtitle: 'Independent sandbox · No main-game saves · Matching logos collide without merging',
    size: 'Size',
    sizeLevel: 'Level {level}',
    collidersOn: 'Colliders: on',
    collidersOff: 'Colliders: off',
    pause: 'Pause',
    resume: 'Resume',
    clear: 'Clear',
    capacityReference: 'Capacity line (reference only)',
    sandboxStatus: '{name} · {count} objects · {state}',
    sandboxPlaying: 'Click the vessel to drop',
    sandboxPaused: 'Paused',
    libraryLabel: 'All logos',
    clampBrand: 'Mechanical clamp test',
  },
  ja: {
    pageTitle: 'LLM ロゴドロップ · LLM Logo Drop',
    clampPageTitle: 'メカニカルクランプ版 · LLM Logo Drop',
    reviewPageTitle: 'Logo コライダー審査',
    sandboxPageTitle: 'Logo 物理サンドボックス · LLM Logo Drop',
    language: '表示言語',
    background: '背景',
    backgroundDefault: 'デフォルト背景',
    backgroundLine: '線画背景',
    backgroundWatercolor: '水彩背景',
    randomMode: 'ランダムローテーション',
    debugToggle: 'コライダー',
    muteOn: 'サウンド：オン',
    muteOff: 'サウンド：オフ',
    restart: 'リスタート',
    score: '進捗 / SCORE',
    best: '最高',
    drops: 'ドロップ：{count} 回',
    pieces: '{count} 個のモデル',
    instructionDrop: 'ポインターで管口の位置を選び、クリックでドロップ。',
    instructionClamp: 'クランプで位置を選び、クリックで開放。',
    instructionMerge: '同じ図形が次のレベルに合成されます。容量ラインを越えると終了です。',
    instructionKeyboard: 'キーボード：← → 移動、スペースでドロップ、R でリスタート。',
    debugLevel: 'デバッグレベル',
    clearData: 'テストデータを削除',
    debugHint: '`?debug=1` でレベルを指定できます。H でコライダーを切り替えます。',
    capacityLine: '容量ライン',
    next: '次',
    nextLoading: '読み込み中',
    chainTitle: '合成チェーン',
    levelCount: '11 レベル',
    chainNote: 'ドラッグで順序を変更。確定後に再開し、サイズも変わります。',
    chainReorderConfirm: '順序を変更すると現在の盤面はクリアされ、ロゴのサイズも新しいレベルに変わります。保存して再開しますか？',
    statusLoading: 'サンプルを読み込んでいます…',
    entryTitle: 'LLM ロゴドロップ',
    entrySubtitle: 'それぞれのサンプルが、衝突によって大きな可能性を解き放ちます。',
    entryLoading: 'サンプルを準備しています…',
    entryStart: '実験を始める',
    entryLoadFailed: '読み込みに失敗しました。再読み込みしてください',
    loadingError: 'リソースの読み込みに失敗しました',
    gameComplete: '実験完了',
    finalScore: 'スコア',
    finalLevel: '最高合成レベル',
    gameOverRestart: 'もう一度実験する',
    gameOverClose: '結果を閉じて最終盤面を見る',
    restartConfirm: '盤面をリセットしてもよろしいですか？',
    currentStatus: '現在：{name} · 容器内に {count} 個のモデル',
    debugStatus: 'デバッグモード：レベルを指定し、H でコライダーを切り替えます。',
    canvasLabel: 'マウスまたは指で狙いを定め、クリックまたは指を離してドロップ',
    canvasClampLabel: 'クランプで狙いを定め、クリックまたは指を離してドロップ',
    gameOverReason: '{name} がラインを越えました：上端 {top}、ライン {limit}、中心 ({x}, {y})',
    missingCollider: '{id} のコライダーがありません',
    canvasError: 'このブラウザでは Canvas 2D コンテキストを作成できません',
    colliderLoadError: 'コライダーを読み込めません：{status}',
    logoLoadTimeout: 'Logo の読み込みがタイムアウトしました：{name}',
    logoLoadFailed: 'Logo を読み込めませんでした：{name}',
    reviewIntro: '太い赤線は外枠、細い線は内部の凸分割です。青い点は重心です。審査結果はローカルに保存されます。',
    reviewProgress: '{reviewed} / {total} 審査済み',
    colliderStats: '{parts} 個の凸部 · {vertices} 頂点 · 外側 {padding}px',
    openGaps: '開いた隙間を閉じています',
    notReviewed: '未審査',
    approved: '承認',
    needsWork: '要修正',
    overlay: '重ねる',
    original: '原画像',
    lines: '輪郭線',
    reviewAria: '{name} コライダー重ね合わせ図',
    sandboxSubtitle: '独立テストページ · メインのセーブデータを共有しません · 同じ Logo は合成せず衝突のみ',
    size: 'サイズ',
    sizeLevel: 'レベル {level}',
    collidersOn: 'コライダー：オン',
    collidersOff: 'コライダー：オフ',
    pause: '一時停止',
    resume: '再開',
    clear: 'クリア',
    capacityReference: '容量ライン（参考のみ）',
    sandboxStatus: '{name} · {count} 個の物体 · {state}',
    sandboxPlaying: '容器をクリックしてドロップ',
    sandboxPaused: '一時停止中',
    libraryLabel: 'すべての Logo',
    clampBrand: 'メカニカルクランプテスト版',
  },
};

const languageCycle: Language[] = ['en', 'zh-TW', 'zh-CN', 'ja'];
const languageLabels: Record<Language, string> = { en: 'EN', 'zh-TW': '繁體中文', 'zh-CN': '简体中文', ja: '日本語' };
const languageNames: Record<Language, string> = { en: 'English', 'zh-TW': '繁體中文', 'zh-CN': '简体中文', ja: '日本語' };

function detectSystemLanguage(): Language {
  const locales = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const locale of locales) {
    const normalized = locale.toLowerCase();
    if (normalized.startsWith('ja')) return 'ja';
    if (normalized.startsWith('zh')) return /hant|tw|hk|mo/.test(normalized) ? 'zh-TW' : 'zh-CN';
    if (normalized.startsWith('en')) return 'en';
  }
  return 'en';
}

export function getLanguage(): Language {
  try {
    const value = localStorage.getItem(STORAGE_KEY) as Language | null;
    if (value && languages.includes(value)) return value;
  } catch {}
  return detectSystemLanguage();
}

export function t(key: string, variables: Record<string, string | number> = {}) {
  const language = getLanguage();
  let text = dictionary[language][key] ?? dictionary['zh-CN'][key] ?? key;
  for (const [name, value] of Object.entries(variables)) text = text.replaceAll(`{${name}}`, String(value));
  return text;
}

export function applyLanguage(root: ParentNode = document) {
  const language = getLanguage();
  if (root === document) document.documentElement.lang = language;
  root.querySelectorAll<HTMLElement>('[data-i18n]').forEach(element => {
    element.textContent = t(element.dataset.i18n!);
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-aria]').forEach(element => {
    element.setAttribute('aria-label', t(element.dataset.i18nAria!));
  });
  root.querySelectorAll<HTMLElement>('[data-i18n-title]').forEach(element => {
    element.title = t(element.dataset.i18nTitle!);
  });
  root.querySelectorAll<HTMLElement>('#language').forEach(control => {
    if (control instanceof HTMLSelectElement) {
      control.value = language;
      return;
    }
    const label = `${t('language')}: ${languageNames[language]}`;
    control.textContent = languageLabels[language];
    control.setAttribute('aria-label', label);
    control.title = label;
  });
}

export function bindLanguage(onChange: () => void) {
  const setLanguage = (language: Language) => {
    try { localStorage.setItem(STORAGE_KEY, language); } catch {}
    applyLanguage();
    onChange();
  };
  for (const control of document.querySelectorAll<HTMLElement>('#language')) {
    if (control instanceof HTMLSelectElement) {
      control.addEventListener('change', () => setLanguage(control.value as Language));
    } else {
      control.addEventListener('click', () => {
        const index = languageCycle.indexOf(getLanguage());
        setLanguage(languageCycle[(index + 1) % languageCycle.length]);
      });
    }
  }
}
