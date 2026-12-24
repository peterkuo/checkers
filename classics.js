'use strict';

// Classic English Draughts / American Checkers Study Library:
// Openings, Tactical Shots, Famous Endgames, and Master Games.
const CheckersClassics = (() => {
  const CATEGORIES = [
    { id: 'all',      zh: '全部',     en: 'All' },
    { id: 'opening',  zh: '經典開局', en: 'Openings' },
    { id: 'tactic',   zh: '陷阱與打擊', en: 'Tactics & Shots' },
    { id: 'endgame',  zh: '經典殘局', en: 'Endgames' },
    { id: 'master',   zh: '大師名局', en: 'Master Games' }
  ];

  const GAMES = [
    {
      id: 'old-faithful',
      cat: 'opening',
      title: { zh: '老忠實開局（Old Faithful）', en: 'Old Faithful Opening' },
      note: {
        zh: '英式跳棋最經典、最平衡的開局，雙方爭奪中心控制並展開對稱交換。',
        en: 'The most classic and balanced opening in English Draughts, fighting cleanly for the center.'
      },
      fen: null,
      moves: ['11-15', '23-19', '8-11', '22-17', '9-13', '17-14', '10x17', '21x14', '15-18', '19-15', '4-8', '24-19']
    },
    {
      id: 'single-corner',
      cat: 'opening',
      title: { zh: '單角開局（Single Corner）', en: 'Single Corner Opening' },
      note: {
        zh: '白方以 22-18 立即發動交換，開闊中路並搶占活躍空間，是進攻型棋手的最愛。',
        en: 'White immediately trades with 22-18, opening the center for dynamic tactical play.'
      },
      fen: null,
      moves: ['11-15', '22-18', '15x22', '25x18', '8-11', '29-25', '4-8', '24-20', '12-16', '25-22', '10-15', '21-17']
    },
    {
      id: 'cross-opening',
      cat: 'opening',
      title: { zh: '十字交叉開局（Cross）', en: 'Cross Opening' },
      note: {
        zh: '白方 23-18 橫切黑方進路，局面緊湊銳利，充滿中路交換與反擊機會。',
        en: 'White crosses Black’s advance with 23-18, creating sharp central tension.'
      },
      fen: null,
      moves: ['11-15', '23-18', '8-11', '27-23', '4-8', '23-19', '10-14', '19x10', '14x23', '26x19', '7x14', '22-17']
    },
    {
      id: 'dyke-opening',
      cat: 'opening',
      title: { zh: '堤防開局（Dyke）', en: 'Dyke Opening' },
      note: {
        zh: '黑方以 15-19 深入白方右翼形成「堤防」楔子，雙方展開激烈的側翼爭奪。',
        en: 'Black drives a wedge into square 19, leading to fierce flank battles.'
      },
      fen: null,
      moves: ['11-15', '22-17', '15-19', '24x15', '10x19', '23x16', '12x19', '25-22', '8-11', '27-23', '4-8', '23x16']
    },
    {
      id: 'two-for-one-shot',
      cat: 'tactic',
      title: { zh: '基礎必學：一換二打擊（2-for-1 Shot）', en: 'Essential Tactic: 2-for-1 Shot' },
      note: {
        zh: '跳棋最核心的戰術母題：先 15-19 送吃一子打開敵陣缺口，再強制連跳吃回兩子！',
        en: 'The fundamental Checkers tactic: pitch 15-19 to open a double jump and win material.'
      },
      fen: 'B:W22,23,25,26,31:B9,10,14,15',
      moves: ['15-19', '23x16', '14-18', '22x15x6']
    },
    {
      id: 'triple-jump-crown',
      cat: 'tactic',
      title: { zh: '三連跳直搗底線升王（Triple Jump Crown）', en: 'Triple Jump to the King Row' },
      note: {
        zh: '黑方以棄子清空跳躍落點，隨後一口氣三連跳直奔底線 30 格升王，震撼逆轉！',
        en: 'Black sacrifices a man to clear the landing squares, then launches a triple jump straight to crowning.'
      },
      fen: 'B:W11,18,22,26,27:B2,3,6,14',
      moves: ['14x23x30', '27-23', '30-26', '23-19', '26x17']
    },
    {
      id: 'back-rank-breach',
      cat: 'tactic',
      title: { zh: '破底升王戰術（Back-Rank Breakthrough）', en: 'Back-Rank Breakthrough' },
      note: {
        zh: '雙方子力均等，黑方利用白方底線空虛，以棄一子強行開路率先升王制勝。',
        en: 'Material is equal, but Black pitches a man to break through White’s weakened back rank.'
      },
      fen: 'B:W22,26,29,31:B13,14,18,19',
      moves: ['18x25', '29x22', '14-18', '22x15', '19-24', '26-22', '24-28']
    },
    {
      id: 'king-double-jump',
      cat: 'tactic',
      title: { zh: '王的回馬槍連跳（King Reversal Shot）', en: 'King Reversal Double Jump' },
      note: {
        zh: '王能前後斜跳的威力：黑方先棄兵誘敵，再讓王倒車連跳收割兩子。',
        en: 'Showcasing the king’s backward jump: Black lures White’s piece forward, then sweeps two men.'
      },
      fen: 'B:W18,22,23,31:B10,15,K27',
      moves: ['15-19', '23x16', '27-24', '18-14', '10x17x26']
    },
    {
      id: 'first-position',
      cat: 'endgame',
      title: { zh: '第一標準殘局（First Position）', en: 'First Position (Classic Endgame)' },
      note: {
        zh: '西洋跳棋史上最著名的必修殘局（Payne 1756）：黑方雙王將白方一王一兵鎖死在單角取勝。',
        en: 'The most famous endgame in Draughts (Payne 1756): two kings lock the defender in the single corner.'
      },
      fen: 'B:W28,K32:BK18,K22',
      moves: ['22-26', '32-27', '26-31', '27-32', '18-23', '32-27', '23x32']
    },
    {
      id: 'two-kings-vs-one',
      cat: 'endgame',
      title: { zh: '殘局必修：雙王捉單王（2K vs 1K）', en: 'Endgame Essential: Two Kings vs One' },
      note: {
        zh: '雙王如何逼退躲在雙角（Double Corner）的單王？關鍵是佔據中路逼對方讓出安全格。',
        en: 'How two kings evict a lone king from the double corner by seizing central control.'
      },
      fen: 'B:WK32:BK18,K22',
      moves: ['22-26', '32-28', '18-23', '28-32', '26-31', '32-28', '23-27', '28-24', '27x20']
    },
    {
      id: 'opposition-endgame',
      cat: 'endgame',
      title: { zh: '殘局精髓：對位搶先（The Move / Opposition）', en: 'Endgame Essence: The Move (Opposition)' },
      note: {
        zh: '雙方僅剩一王對一王一兵，佔據「對位先手」的一方將對手逼入無步可走的窘境。',
        en: 'Holding the opposition puts the defender in zugzwang and decides the endgame.'
      },
      fen: 'B:WK30:BK17',
      moves: ['17-22', '30-26', '22x31']
    },
    {
      id: 'breeches-fork',
      cat: 'endgame',
      title: { zh: '王的絕技：雙吃叉擊（Breeches Fork）', en: 'King Tactic: The Breeches' },
      note: {
        zh: '一隻王切入敵方兩枚棋子之間，無論對手怎麼逃，下一步必定得子。',
        en: 'A king slips between two enemy pieces, winning one regardless of how the opponent responds.'
      },
      fen: 'B:W18,20,K31:B10,K15',
      moves: ['15x22', '31-26', '22x31', '20-16', '31-27']
    },
    {
      id: 'tinsley-chinook-style',
      cat: 'master',
      title: { zh: '大師對局：丁斯利式中心控制（Tinsley Style）', en: 'Master Game: Tinsley Center Control' },
      note: {
        zh: '致敬史上最偉大的跳棋世界冠軍 Marion Tinsley：穩守底線、精算交換，逐步壓縮對手空間。',
        en: 'Inspired by Marion Tinsley: solid back-rank defense and surgical center exchanges.'
      },
      fen: null,
      moves: [
        '11-15', '23-19', '8-11', '22-17', '11-16', '24-20',
        '16x23', '27x11', '7x16', '20x11', '3-7', '25-22',
        '7x16', '22-18', '9-14', '18x9', '5x14', '29-25'
      ]
    },
    {
      id: 'paisley-counter',
      cat: 'master',
      title: { zh: '佩斯利反擊名局（Paisley Counterattack）', en: 'Paisley Counterattack' },
      note: {
        zh: '黑方 11-16 誘敵深入，隨後以連鎖交換反客為主控制主對角線。',
        en: 'Black invites White forward with 11-16, then seizes the main diagonal via crisp exchanges.'
      },
      fen: null,
      moves: [
        '11-16', '24-19', '8-11', '22-18', '4-8', '25-22',
        '16-20', '22-17', '11-16', '18-14', '9x18', '23x14',
        '16x23', '26x19', '10-15', '19x10'
      ]
    }
  ];

  function listGames(category = 'all', query = '') {
    const q = String(query || '').trim().toLowerCase();
    return GAMES.filter(g => {
      if (category && category !== 'all' && g.cat !== category) return false;
      if (!q) return true;
      return g.title.zh.toLowerCase().includes(q)
        || g.title.en.toLowerCase().includes(q)
        || g.note.zh.toLowerCase().includes(q)
        || g.note.en.toLowerCase().includes(q);
    });
  }

  function getGameById(id) {
    return GAMES.find(g => g.id === id) || null;
  }

  return { CATEGORIES, GAMES, listGames, getGameById };
})();

if (typeof module !== 'undefined' && module.exports) module.exports = CheckersClassics;
