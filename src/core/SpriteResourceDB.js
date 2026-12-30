import { FootballerResourceKey } from '../Constants.js';

const RES_PREFIX = 'img/Resources/';

function toPaths(keys) {
  return keys.map((k) => `${RES_PREFIX}${k}.png`);
}

export class FootballerAnimResource {
  constructor(def) {
    this.holdFrames = toPaths(def.hold);
    this.hurtFrames = toPaths(def.hurt);
    this.idleFrames = toPaths(def.idle);
    this.runFrames = toPaths(def.run);
    this.runBallFrames = toPaths(def.runBall);
    this.windupFrames = toPaths(def.windup);

    // C# aliases
    this._hold_frames = this.holdFrames;
    this._hurt_frames = this.hurtFrames;
    this._idle_frames = this.idleFrames;
    this._run_frames = this.runFrames;
    this._run_ball_frames = this.runBallFrames;
    this._windup_frames = this.windupFrames;
  }

  animationsAddToAnimator(animator) {
    animator.addAnim(FootballerAnimResource.ANIM_HOLD, this.holdFrames, 5);
    animator.addAnim(FootballerAnimResource.ANIM_HURT, this.hurtFrames, 5);
    animator.addAnim(FootballerAnimResource.ANIM_IDLE, this.idleFrames, 5);
    animator.addAnim(FootballerAnimResource.ANIM_RUN, this.runFrames, 5);
    animator.addAnim(FootballerAnimResource.ANIM_RUN_BALL, this.runBallFrames, 5);
    animator.addAnim(FootballerAnimResource.ANIM_WINDUP, this.windupFrames, 5);
  }

  animations_add_to_animator(animator) {
    this.animationsAddToAnimator(animator);
  }

  getAllPaths() {
    return [
      ...this.holdFrames,
      ...this.hurtFrames,
      ...this.idleFrames,
      ...this.runFrames,
      ...this.runBallFrames,
      ...this.windupFrames,
    ];
  }
}

FootballerAnimResource.ANIM_HOLD = 'hold';
FootballerAnimResource.ANIM_HURT = 'hurt';
FootballerAnimResource.ANIM_IDLE = 'idle';
FootballerAnimResource.ANIM_RUN = 'run';
FootballerAnimResource.ANIM_RUN_BALL = 'run_ball';
FootballerAnimResource.ANIM_WINDUP = 'windup';

const FOOTBALLER_RESOURCES = {
  [FootballerResourceKey.Player1]: new FootballerAnimResource({
    hold: [
      'Player1/Hold/P1_Hold_0',
      'Player1/Hold/P1_Hold_2',
      'Player1/Hold/P1_Hold_4',
      'Player1/Hold/P1_Hold_6',
    ],
    hurt: [
      'Player1/Hurt/P1_Hurt_0',
      'Player1/Hurt/P1_Hurt_1',
      'Player1/Hurt/P1_Hurt_2',
      'Player1/Hurt/P1_Hurt_3',
    ],
    idle: [
      'Player1/Idle/P1 Idle_0',
      'Player1/Idle/P1 Idle_2',
      'Player1/Idle/P1 Idle_3',
      'Player1/Idle/P1 Idle_4',
      'Player1/Idle/P1 Idle_5',
      'Player1/Idle/P1 Idle_6',
      'Player1/Idle/P1 Idle_7',
      'Player1/Idle/P1 Idle_8',
    ],
    run: [
      'Player1/Run/P1_Run_0',
      'Player1/Run/P1_Run_1',
      'Player1/Run/P1_Run_2',
      'Player1/Run/P1_Run_3',
      'Player1/Run/P1_Run_4',
      'Player1/Run/P1_Run_5',
      'Player1/Run/P1_Run_6',
      'Player1/Run/P1_Run_7',
    ],
    runBall: [
      'Player1/Run Ball/P1_Runball_0',
      'Player1/Run Ball/P1_Runball_1',
      'Player1/Run Ball/P1_Runball_2',
      'Player1/Run Ball/P1_Runball_3',
      'Player1/Run Ball/P1_Runball_4',
      'Player1/Run Ball/P1_Runball_5',
      'Player1/Run Ball/P1_Runball_6',
      'Player1/Run Ball/P1_Runball_7',
    ],
    windup: [
      'Player1/Windup/P1_Windup__000',
      'Player1/Windup/P1_Windup__001',
      'Player1/Windup/P1_Windup__002',
      'Player1/Windup/P1_Windup__003',
      'Player1/Windup/P1_Windup__004',
      'Player1/Windup/P1_Windup__005',
      'Player1/Windup/P1_Windup__006',
      'Player1/Windup/P1_Windup__007',
    ],
  }),

  [FootballerResourceKey.Enemy2]: new FootballerAnimResource({
    hold: [
      'Enemy2/Hold/E2_Hold__000',
      'Enemy2/Hold/E2_Hold__001',
      'Enemy2/Hold/E2_Hold__002',
      'Enemy2/Hold/E2_Hold__003',
    ],
    hurt: [
      'Enemy2/Hurt/E2_Hurt__000',
      'Enemy2/Hurt/E2_Hurt__001',
      'Enemy2/Hurt/E2_Hurt__002',
      'Enemy2/Hurt/E2_Hurt__003',
    ],
    idle: [
      'Enemy2/Idle/E2_Idle__000',
      'Enemy2/Idle/E2_Idle__001',
      'Enemy2/Idle/E2_Idle__002',
      'Enemy2/Idle/E2_Idle__003',
      'Enemy2/Idle/E2_Idle__004',
      'Enemy2/Idle/E2_Idle__005',
      'Enemy2/Idle/E2_Idle__006',
      'Enemy2/Idle/E2_Idle__007',
    ],
    run: [
      'Enemy2/Run/E2_Run__000',
      'Enemy2/Run/E2_Run__001',
      'Enemy2/Run/E2_Run__002',
      'Enemy2/Run/E2_Run__003',
      'Enemy2/Run/E2_Run__004',
      'Enemy2/Run/E2_Run__005',
      'Enemy2/Run/E2_Run__006',
      'Enemy2/Run/E2_Run__007',
    ],
    runBall: [
      'Enemy2/Run Ball/E2_Run Ball__000',
      'Enemy2/Run Ball/E2_Run Ball__001',
      'Enemy2/Run Ball/E2_Run Ball__002',
      'Enemy2/Run Ball/E2_Run Ball__003',
      'Enemy2/Run Ball/E2_Run Ball__004',
      'Enemy2/Run Ball/E2_Run Ball__005',
      'Enemy2/Run Ball/E2_Run Ball__006',
      'Enemy2/Run Ball/E2_Run Ball__007',
    ],
    windup: [
      'Enemy2/Windup/E2_Windup__000',
      'Enemy2/Windup/E2_Windup__001',
      'Enemy2/Windup/E2_Windup__002',
      'Enemy2/Windup/E2_Windup__003',
      'Enemy2/Windup/E2_Windup__004',
      'Enemy2/Windup/E2_Windup__005',
      'Enemy2/Windup/E2_Windup__006',
      'Enemy2/Windup/E2_Windup__007',
    ],
  }),

  [FootballerResourceKey.Enemy3]: new FootballerAnimResource({
    hold: [
      'Enemy3/Hold/E3_Hold__000',
      'Enemy3/Hold/E3_Hold__001',
      'Enemy3/Hold/E3_Hold__002',
      'Enemy3/Hold/E3_Hold__003',
    ],
    hurt: [
      'Enemy3/Hurt/E3_Hurt__000',
      'Enemy3/Hurt/E3_Hurt__001',
      'Enemy3/Hurt/E3_Hurt__002',
      'Enemy3/Hurt/E3_Hurt__003',
    ],
    idle: [
      'Enemy3/Idle/E3_Idle__000',
      'Enemy3/Idle/E3_Idle__001',
      'Enemy3/Idle/E3_Idle__002',
      'Enemy3/Idle/E3_Idle__003',
      'Enemy3/Idle/E3_Idle__004',
      'Enemy3/Idle/E3_Idle__005',
      'Enemy3/Idle/E3_Idle__006',
      'Enemy3/Idle/E3_Idle__007',
    ],
    run: [
      'Enemy3/Run/E3_Run__000',
      'Enemy3/Run/E3_Run__001',
      'Enemy3/Run/E3_Run__002',
      'Enemy3/Run/E3_Run__003',
      'Enemy3/Run/E3_Run__004',
      'Enemy3/Run/E3_Run__005',
      'Enemy3/Run/E3_Run__006',
      'Enemy3/Run/E3_Run__007',
    ],
    runBall: [
      'Enemy3/Run Ball/E3_Run Ball__000',
      'Enemy3/Run Ball/E3_Run Ball__001',
      'Enemy3/Run Ball/E3_Run Ball__002',
      'Enemy3/Run Ball/E3_Run Ball__003',
      'Enemy3/Run Ball/E3_Run Ball__004',
      'Enemy3/Run Ball/E3_Run Ball__005',
      'Enemy3/Run Ball/E3_Run Ball__006',
      'Enemy3/Run Ball/E3_Run Ball__007',
    ],
    windup: [
      'Enemy3/Windup/E3_Windup__000',
      'Enemy3/Windup/E3_Windup__001',
      'Enemy3/Windup/E3_Windup__002',
      'Enemy3/Windup/E3_Windup__003',
      'Enemy3/Windup/E3_Windup__004',
      'Enemy3/Windup/E3_Windup__005',
      'Enemy3/Windup/E3_Windup__006',
      'Enemy3/Windup/E3_Windup__007',
    ],
  }),

  [FootballerResourceKey.EnemyGoalie]: new FootballerAnimResource({
    hold: [
      'Enemy Goalie/Hold/EG_Hold__000',
      'Enemy Goalie/Hold/EG_Hold__001',
      'Enemy Goalie/Hold/EG_Hold__002',
      'Enemy Goalie/Hold/EG_Hold__003',
    ],
    hurt: [
      'Enemy Goalie/Hurt/EG_Hurt__000',
      'Enemy Goalie/Hurt/EG_Hurt__001',
      'Enemy Goalie/Hurt/EG_Hurt__002',
      'Enemy Goalie/Hurt/EG_Hurt__003',
    ],
    idle: [
      'Enemy Goalie/Idle/EG_Idle__000',
      'Enemy Goalie/Idle/EG_Idle__001',
      'Enemy Goalie/Idle/EG_Idle__002',
      'Enemy Goalie/Idle/EG_Idle__003',
      'Enemy Goalie/Idle/EG_Idle__004',
      'Enemy Goalie/Idle/EG_Idle__005',
      'Enemy Goalie/Idle/EG_Idle__006',
      'Enemy Goalie/Idle/EG_Idle__007',
    ],
    run: [
      'Enemy Goalie/Run/EG_Run__000',
      'Enemy Goalie/Run/EG_Run__001',
      'Enemy Goalie/Run/EG_Run__002',
      'Enemy Goalie/Run/EG_Run__003',
      'Enemy Goalie/Run/EG_Run__004',
      'Enemy Goalie/Run/EG_Run__005',
      'Enemy Goalie/Run/EG_Run__006',
      'Enemy Goalie/Run/EG_Run__007',
    ],
    runBall: [
      'Enemy Goalie/Run Ball/EG_Run Ball__000',
      'Enemy Goalie/Run Ball/EG_Run Ball__001',
      'Enemy Goalie/Run Ball/EG_Run Ball__002',
      'Enemy Goalie/Run Ball/EG_Run Ball__003',
      'Enemy Goalie/Run Ball/EG_Run Ball__004',
      'Enemy Goalie/Run Ball/EG_Run Ball__005',
      'Enemy Goalie/Run Ball/EG_Run Ball__006',
      'Enemy Goalie/Run Ball/EG_Run Ball__007',
    ],
    windup: [
      'Enemy Goalie/Windup/EG_Windup__000',
      'Enemy Goalie/Windup/EG_Windup__001',
      'Enemy Goalie/Windup/EG_Windup__002',
      'Enemy Goalie/Windup/EG_Windup__003',
      'Enemy Goalie/Windup/EG_Windup__004',
      'Enemy Goalie/Windup/EG_Windup__005',
      'Enemy Goalie/Windup/EG_Windup__006',
      'Enemy Goalie/Windup/EG_Windup__007',
    ],
  }),
};

const BALL_ANIM = toPaths([
  'Ball/Ball__000',
  'Ball/Ball__001',
  'Ball/Ball__002',
  'Ball/Ball__003',
]);

const COLLISION_ANIM = toPaths([
  'Collision/Collide1',
  'Collision/Collide2',
  'Collision/Collide3',
  'Collision/Collide4',
]);

const CATCH_ANIM = toPaths([
  'Catch/Catch1',
  'Catch/Catch2',
  'Catch/Catch3',
  'Catch/Catch4',
  'Catch/Catch5',
]);

export const SpriteResourceDB = {
  _ball_anim: BALL_ANIM,
  _collision_anim: COLLISION_ANIM,
  _catch_anim: CATCH_ANIM,

  getFootballerAnimResource(key) {
    return FOOTBALLER_RESOURCES[key];
  },

  get_footballer_anim_resource(key) {
    return FOOTBALLER_RESOURCES[key];
  },

  getBallAnim() {
    return BALL_ANIM;
  },

  get_ball_anim() {
    return BALL_ANIM;
  },

  getCollisionAnim() {
    return COLLISION_ANIM;
  },

  getCatchAnim() {
    return CATCH_ANIM;
  },

  getAllSpritePaths() {
    const all = [];
    for (const resc of Object.values(FOOTBALLER_RESOURCES)) {
      all.push(...resc.getAllPaths());
    }
    all.push(...BALL_ANIM, ...COLLISION_ANIM, ...CATCH_ANIM);
    return all;
  },
};

export default SpriteResourceDB;
