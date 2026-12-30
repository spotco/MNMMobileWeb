export const CANVAS_WIDTH = 1000;
export const CANVAS_HEIGHT = 562;

export const FIXED_DT = 1 / 60;

export const PauseFlags = Object.freeze({
  Ai: 1 << 0,
  TimeOut: 1 << 5,
  TalkingHeadStop: 1 << 6,
});

export const PanelIds = Object.freeze({
  Title: 'TitlePanel',
  Game: 'GamePanel',
  Tv: 'TVPanel',
});

export const AudioClipIds = Object.freeze({
  BGM_FANFARE: 'bgm_fanfare',
  BGM_MAIN_LOOP: 'bgm_main_loop',
  BGM_MENU_INTRO: 'bgm_menu_intro',
  BGM_MENU_LOOP: 'bgm_menu_loop',
});

export const GameLevel = Object.freeze({
  Level1: 'Level1',
  Level2: 'Level2',
  Level3: 'Level3',
  End: 'End',
});

export const RepeatReason = Object.freeze({
  Timeout: 'Timeout',
  ScoredOn: 'ScoredOn',
  None: 'None',
});

export const Team = Object.freeze({
  PlayerTeam: 'PlayerTeam',
  EnemyTeam: 'EnemyTeam',
  None: 'None',
});

export const Difficulty = Object.freeze({
  Easy: 'Easy',
  Normal: 'Normal',
  Hard: 'Hard',
});

export const FieldPosition = Object.freeze({
  Keeper: 'Keeper',
  Defender: 'Defender',
  Attacker: 'Attacker',
});

export const FieldRegion = Object.freeze({
  Backfield: 'Backfield',
  Midfield: 'Midfield',
  Forwardfield: 'Forwardfield',
  None: 'None',
});

export const CommentaryEvent = Object.freeze({
  Idle: 'Idle',
  PassComplete: 'PassComplete',
  Fumbled: 'Fumbled',
  Interception: 'Interception',
  Block: 'Block',
  ShotOnGoal: 'ShotOnGoal',
  OutOfBounds: 'OutOfBounds',
});

export const FootballerResourceKey = Object.freeze({
  Enemy2: 'Enemy2',
  Enemy3: 'Enemy3',
  Player1: 'Player1',
  EnemyGoalie: 'EnemyGoalie',
});
