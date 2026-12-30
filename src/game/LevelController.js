/**
 * Port of Assets/Scripts/LevelController.cs
 * Orchestrates the full match lifecycle: Opening sequence, GamePlay, Tactical Timeout,
 * GoalZoomOut, spawning formations for all 3 quarters, scoring, timers, and particles.
 */

import {
  CommentaryEvent,
  Difficulty,
  FIXED_DT,
  FieldPosition,
  FootballerResourceKey,
  GameLevel,
  PanelIds,
  PauseFlags,
  RepeatReason,
  Team,
} from '../Constants.js';
import { BotBase } from '../ai/BotBase.js';
import { ImprovedAIController } from '../ai/ImprovedAI.js';
import { TeamBase } from '../ai/TeamBase.js';
import {
  RotateFadeOutSPParticle,
  SPParticleSystem,
} from '../core/SPParticleSystem.js';
import {
  FootballerAnimResource,
  SpriteResourceDB,
} from '../core/SpriteResourceDB.js';
import { CurveAnimUtil, Util, UzuMath } from '../Util.js';
import { AnimatedGoalPost } from './AnimatedGoalPost.js';
import { GenericFootballer, GenericFootballerMode } from './GenericFootballer.js';
import { InGameCommentaryManager } from './InGameCommentaryManager.js';
import { LooseBall } from './LooseBall.js';
import {
  DOUBLE_TAP_WINDOW_MS,
  MNMTouchControlManager,
} from './MNMTouchControlManager.js';
import { PathRenderer } from './PathRenderer.js';
import { Referee, RefereeMode } from './Referee.js';

export const LevelControllerMode = Object.freeze({
  Opening: 'Opening',
  GamePlay: 'GamePlay',
  Timeout: 'Timeout',
  GoalZoomOut: 'GoalZoomOut',
});

export const StartMode = Object.freeze({
  Sequence: 'Sequence',
  Immediate: 'Immediate',
});

const MOUSE_TARGET_CT_MAX = 20;
const MOUSE_TARGET_SPRITE = 'img/Sprites/_UI/mouse_target.png';
const MOUSE_TARGET_ORDER = 1060;
const PARTICLE_ORDER = 320000;

const BLOOD_SPRITE = 'img/Sprites/_FX/blood_img.png';
const BALL_TRAIL_SPRITE = 'img/Sprites/_FX/Ball trail.png';
const CONFETTI_SPRITE = 'img/Sprites/_FX/Confetti/Confetti1.png';
const REF_NOTICE_SPRITE = 'img/Sprites/_FX/Ref notice.png';

export class LevelController {
  constructor(main) {
    this.main = main;
    const bounds = main.sceneData.bounds;
    const field = main.sceneData.field;

    this.m_gameBounds = bounds.gameBounds;
    this.m_ballBounds = bounds.ballBounds;
    this.m_minGameBounds = bounds.minGameBounds;

    this.m_playerGoal = new AnimatedGoalPost(main, 'player');
    this.m_enemyGoal = new AnimatedGoalPost(main, 'enemy');

    this._left_goal_line = {
      x: field.leftGoalLineTop[0],
      y: field.leftGoalLineTop[1],
      z: 0,
    };
    this._right_goal_line = {
      x: field.rightGoalLineTop[0],
      y: field.rightGoalLineTop[1],
      z: 0,
    };

    this.m_pathRenderer = new PathRenderer();
    this.m_playerTeamFootballers = [];
    this.m_enemyTeamFootballers = [];
    this.m_playerTeamFootballersWithBall = [];
    this.m_enemyTeamFootballersWithBall = [];

    this.m_timeoutSelectedFootballer = null;
    this._timeout_selected_by_key = false;
    this.m_looseBalls = [];
    this.m_matchOpeningAnimIds = [];
    this.m_particles = new SPParticleSystem();

    this.m_currentMode = LevelControllerMode.Opening;
    this.m_playerTeam = null;
    this.m_enemyTeam = null;

    this.m_topReferee = new Referee(main);
    this.m_bottomReferee = new Referee(main);

    this.m_commentaryManager = new InGameCommentaryManager(main);
    this._control_manager = new MNMTouchControlManager(main);
    this.m_improvedAI = new ImprovedAIController(this.main);

    this._currentDifficulty = Difficulty.Easy;
    this.__commentary_last_team_to_own_ball = Team.None;
    this._prev_ball_owner = null;

    this._camera_focus_position = { x: 0, y: -300, z: 0 };
    this._goalzoomoutfocuspos = { x: 0, y: -300, z: 0 };
    this._countdown_ct = 0;
    this._last_countdown_ct = 0;

    this._try_gameplay_select_footballer = null;
    this._try_gameplay_select_footballer_time = 0;

    this._mouse_target_ct = 0;
    this._mouseTargetAlpha = 0;
    this._mouseTargetScale = 50;
    this._mouseTargetPos = { x: 0, y: 0, z: 0 };
    this._mouseTargetTheta = 0;

    this._player_team_score = 0;
    this._enemy_team_score = 0;
    this._time_remaining_ms = 300000;
    this._quarter_display = '1ST';
  }

  get CurrentDifficulty() {
    return this._currentDifficulty;
  }

  set CurrentDifficulty(val) {
    this._currentDifficulty = val;
  }

  StartLevel(startMode = StartMode.Sequence) {
    this.main.audioController?.PlayEffect('crowd');
    this.ResetLevel();
    this.m_improvedAI?.reset();
    this._control_manager.i_initialize();

    this.m_commentaryManager = new InGameCommentaryManager(this.main);
    this.m_commentaryManager.i_initialize();

    this.m_playerTeam = this._createTeam(Team.PlayerTeam);
    this.m_enemyTeam = this._createTeam(Team.EnemyTeam);

    this.set_time_remaining_seconds(300);

    if (this._currentDifficulty === Difficulty.Easy) {
      this.set_time_remaining_seconds(300);
      this._player_team_score = 0;
      this._enemy_team_score = 0;
      this._quarter_display = '1ST';
      this._spawnTeam(
        7,
        this.m_playerTeam,
        [7, 6, 8],
        [
          FootballerResourceKey.Player1,
          FootballerResourceKey.Player1,
          FootballerResourceKey.Player1,
        ],
        [FieldPosition.Keeper, FieldPosition.Defender, FieldPosition.Defender]
      );
      this._spawnTeam(
        10,
        this.m_enemyTeam,
        [16, 12, 14],
        [
          FootballerResourceKey.EnemyGoalie,
          FootballerResourceKey.Enemy3,
          FootballerResourceKey.Enemy3,
        ],
        [FieldPosition.Keeper, FieldPosition.Defender, FieldPosition.Defender]
      );
      this.m_commentaryManager.notify_do_tutorial();
    } else if (this._currentDifficulty === Difficulty.Normal) {
      this.set_time_remaining_seconds(200);
      this._player_team_score = 2;
      this._enemy_team_score = 2;
      this._quarter_display = '2ND';
      this._spawnTeam(
        7,
        this.m_playerTeam,
        [7, 3, 4, 5],
        [
          FootballerResourceKey.Player1,
          FootballerResourceKey.Player1,
          FootballerResourceKey.Player1,
          FootballerResourceKey.Player1,
        ],
        [
          FieldPosition.Keeper,
          FieldPosition.Defender,
          FieldPosition.Defender,
          FieldPosition.Attacker,
        ]
      );
      this._spawnTeam(
        10,
        this.m_enemyTeam,
        [16, 12, 14, 13],
        [
          FootballerResourceKey.EnemyGoalie,
          FootballerResourceKey.Enemy3,
          FootballerResourceKey.Enemy3,
          FootballerResourceKey.Enemy2,
        ],
        [
          FieldPosition.Keeper,
          FieldPosition.Defender,
          FieldPosition.Defender,
          FieldPosition.Attacker,
        ]
      );
    } else {
      this.set_time_remaining_seconds(120);
      this._player_team_score = 4;
      this._enemy_team_score = 4;
      this._quarter_display = '4TH';
      this._spawnTeam(
        7,
        this.m_playerTeam,
        [7, 3, 5, 6, 8],
        [
          FootballerResourceKey.Player1,
          FootballerResourceKey.Player1,
          FootballerResourceKey.Player1,
          FootballerResourceKey.Player1,
          FootballerResourceKey.Player1,
        ],
        [
          FieldPosition.Keeper,
          FieldPosition.Defender,
          FieldPosition.Defender,
          FieldPosition.Attacker,
          FieldPosition.Attacker,
        ]
      );
      this._spawnTeam(
        10,
        this.m_enemyTeam,
        [16, 12, 14, 9, 11],
        [
          FootballerResourceKey.EnemyGoalie,
          FootballerResourceKey.Enemy3,
          FootballerResourceKey.Enemy3,
          FootballerResourceKey.Enemy2,
          FootballerResourceKey.Enemy2,
        ],
        [
          FieldPosition.Keeper,
          FieldPosition.Defender,
          FieldPosition.Defender,
          FieldPosition.Attacker,
          FieldPosition.Attacker,
        ]
      );
    }

    this.m_topReferee.sim_initialize(RefereeMode.Top);
    this.m_bottomReferee.sim_initialize(RefereeMode.Bottom);

    this._camera_focus_position = { x: 0, y: -300, z: 0 };
    this.main.gameCamera?.SetTargetPos(this._camera_focus_position);
    this.main.gameCamera?.SetTargetZoom(800);

    if (startMode === StartMode.Immediate) {
      this._doMatchOpeningImmediate();
    } else {
      this._doMatchOpeningSequence();
    }
  }

  _doMatchOpeningSequence() {
    this.m_currentMode = LevelControllerMode.Opening;
    this._countdown_ct = 0;

    const allBots = [
      ...this.m_playerTeam.TeamMembers,
      ...this.m_enemyTeam.TeamMembers,
    ];

    for (let i = 0; i < allBots.length; i++) {
      const bot = allBots[i];
      const footballer = bot.footballer;
      footballer.force_play_animation(FootballerAnimResource.ANIM_RUN);
      footballer.force_facing_direction(bot.HomePosition.x >= footballer.pos.x);

      const d = Util.vecDist(footballer.pos, bot.HomePosition);
      const r = Util.randRange(200.0, 220.0);
      const t = d / r;
      this._countdown_ct = Math.max(this._countdown_ct, t);
      this._last_countdown_ct = this._countdown_ct;

      const animDesc = this.main.tweenManager
        .move(footballer, bot.HomePosition, t)
        .setEase('linear');
      const animId = animDesc.id;
      animDesc.setOnComplete(() => {
        footballer.force_play_animation(FootballerAnimResource.ANIM_IDLE);
        footballer.force_facing_direction(bot.Team === Team.PlayerTeam);
        const idx = this.m_matchOpeningAnimIds.indexOf(animId);
        if (idx !== -1) this.m_matchOpeningAnimIds.splice(idx, 1);
      });

      this.m_matchOpeningAnimIds.push(animId);
    }

    const center = this.main.fieldController.GetFieldCenter();
    this.m_topReferee.pos = { x: center.x, y: center.y, z: center.z || 0 };
    this.CreateLooseBall(this.m_topReferee.pos, { x: 0, y: 0 });
  }

  _doMatchOpeningImmediate() {
    this.m_currentMode = LevelControllerMode.GamePlay;

    const allBots = [
      ...this.m_playerTeam.TeamMembers,
      ...this.m_enemyTeam.TeamMembers,
    ];

    for (let i = 0; i < allBots.length; i++) {
      const bot = allBots[i];
      bot.footballer.pos.x = bot.HomePosition.x;
      bot.footballer.pos.y = bot.HomePosition.y;
      bot.footballer.pos.z = bot.HomePosition.z || 0;
      bot.footballer.sync_last_pos();
      bot.footballer.force_play_animation(FootballerAnimResource.ANIM_IDLE);
      bot.footballer.force_facing_direction(bot.Team === Team.PlayerTeam);
    }

    const pos = this.main.fieldController.GetFieldCenter();
    this.CreateLooseBall(pos, { x: 0, y: 0 });
    this.m_enemyTeam.StartMatch();
  }

  ResetLevel() {
    if (this.m_pathRenderer) {
      this.m_pathRenderer.clear_paths();
    }

    for (let i = 0; i < this.m_matchOpeningAnimIds.length; i++) {
      this.main.tweenManager?.cancel(this.m_matchOpeningAnimIds[i]);
    }
    this.m_matchOpeningAnimIds.length = 0;

    this.m_playerTeam = null;
    this.m_enemyTeam = null;
    this.m_improvedAI?.reset();
    this.m_looseBalls.length = 0;
    this.m_playerTeamFootballers.length = 0;
    this.m_enemyTeamFootballers.length = 0;
    this.m_playerTeamFootballersWithBall.length = 0;
    this.m_enemyTeamFootballersWithBall.length = 0;
    this.m_timeoutSelectedFootballer = null;
    this._timeout_selected_by_key = false;
    this._prev_ball_owner = null;
    this._try_gameplay_select_footballer = null;
    this.__commentary_last_team_to_own_ball = Team.None;

    if (this.m_particles) {
      this.m_particles.clear();
    }

    this.main.unpause(PauseFlags.TimeOut | PauseFlags.Ai);
    this.main.uiPanelGame?.bgm_audio_set_paused_mode(false);
    if (this.main.uiPanelGame) {
      this.main.uiPanelGame._fadein.set_alpha(0);
      this.main.uiPanelGame._fadein.set_target_alpha(0);
      this.main.uiPanelGame._chats.clear_messages();
    }
    this.main.gameCamera?.reset();
  }

  _spawnTeam(centerRegion, team, regions, resources, fieldPositions) {
    const startOffset = 100.0;
    const centerPos = this.main.fieldController.GetRegionPosition(centerRegion);
    const deltaAngle = Util.deg2rad * (360.0 / regions.length);
    const bots = [];

    for (let i = 0; i < regions.length; i++) {
      const dir = UzuMath.RadiansToDirectionVector(deltaAngle * i);
      const spawnPos = {
        x: centerPos.x + dir.x * startOffset,
        y: centerPos.y + dir.y * startOffset,
        z: 0,
      };
      const bot = this._createFootballer(
        team,
        spawnPos,
        SpriteResourceDB.get_footballer_anim_resource(resources[i])
      );
      bot.HomePosition = this.main.fieldController.GetRegionPosition(regions[i]);
      bot.FieldPosition = fieldPositions[i];
      bots.push(bot);
    }

    team.SetPlayers(bots);
  }

  TouchBeginWithScreenPosition(spos, isRightOrShift = false) {
    this._control_manager.TouchBeginWithScreenPosition(spos, isRightOrShift);
  }

  TouchHoldWithScreenPosition(spos) {
    this._control_manager.TouchHoldWithScreenPosition(spos);
  }

  TouchEnd() {
    this._control_manager.TouchEnd();
  }

  GetID() {
    return 1;
  }

  notify_pause_button_toggled() {
    this._control_manager.notify_pause_button_toggled();
  }

  onAIModeChanged(enabled) {
    if (!enabled) {
      this.m_improvedAI?.restoreClassicAI();
    } else {
      this.m_improvedAI?.reset();
    }
  }

  hasPlayerBall() {
    return this.m_playerTeamFootballersWithBall.length > 0;
  }

  isThrowAimArmed() {
    return Boolean(this._control_manager?.isThrowAimArmed());
  }

  isPlayerChargingThrow() {
    return (
      this.m_playerTeamFootballersWithBall.length > 0 &&
      Boolean(this.m_playerTeamFootballersWithBall[0]?._ball_charging)
    );
  }

  toggleThrowAimArmed() {
    if (
      this.m_currentMode !== LevelControllerMode.GamePlay ||
      this.m_playerTeamFootballersWithBall.length === 0
    ) {
      this._control_manager.setThrowAimArmed(false);
      return false;
    }
    return this._control_manager.toggleThrowAimArmed();
  }

  enterTimeout() {
    if (this.m_currentMode !== LevelControllerMode.GamePlay) return;
    this._control_manager.setThrowAimArmed(false);
    for (let i = 0; i < this.m_playerTeamFootballers.length; i++) {
      this.m_playerTeamFootballers[i].timeout_start();
    }
    this.m_currentMode = LevelControllerMode.Timeout;
    this.m_timeoutSelectedFootballer = null;
    this._timeout_selected_by_key = false;
    this.main.pause(PauseFlags.TimeOut);
    this.m_commentaryManager.notify_tutorial_just_pressed_space();
    this.main.audioController?.PlayEffect('sfx_pause');
    this.main.uiPanelGame?.bgm_audio_set_paused_mode(true);
  }

  exitTimeout() {
    if (this.m_currentMode !== LevelControllerMode.Timeout) return;
    this.m_currentMode = LevelControllerMode.GamePlay;
    this.m_timeoutSelectedFootballer = null;
    this._timeout_selected_by_key = false;
    for (let i = 0; i < this.m_playerTeamFootballers.length; i++) {
      this.m_playerTeamFootballers[i].timeout_end();
    }
    this.main.unpause(PauseFlags.TimeOut);
    this.main.audioController?.PlayEffect('sfx_unpause');
    this.main.uiPanelGame?.bgm_audio_set_paused_mode(false);
  }

  triggerScore(team) {
    if (team === Team.PlayerTeam) {
      this._enemy_goal_score(this.m_enemyGoal.pos);
      this.m_enemyGoal.play_eat_anim(40);
      this.main.audioController?.PlayEffect('sfx_checkpoint');
    } else {
      this._player_goal_score(this.m_playerGoal.pos);
      this.m_playerGoal.play_eat_anim(40);
      this.main.uiPanelGame?._chats.clear_messages();
      this.main.audioController?.PlayEffect('sfx_checkpoint');
    }
  }

  fixedUpdate() {
    if (this.main.currentPanelId !== PanelIds.Game) return;

    // Update component-level FixedUpdates (matching Unity MonoBehaviour.FixedUpdate)
    this.m_playerGoal.fixedUpdate();
    this.m_enemyGoal.fixedUpdate();
    this.m_pathRenderer.update();
    this.m_topReferee.fixedUpdate();
    this.m_bottomReferee.fixedUpdate();

    for (let i = 0; i < this.m_playerTeamFootballers.length; i++) {
      this.m_playerTeamFootballers[i].fixedUpdate();
    }
    for (let i = 0; i < this.m_enemyTeamFootballers.length; i++) {
      this.m_enemyTeamFootballers[i].fixedUpdate();
    }
    for (let i = 0; i < this.m_looseBalls.length; i++) {
      this.m_looseBalls[i].fixedUpdate();
    }

    // Update AI: Classic Unity C# AI when Improved AI is OFF, ImprovedAIController when ON
    if (!this.main.isImprovedAI()) {
      if (this.m_enemyTeam) {
        this.m_enemyTeam.FixedUpdate(FIXED_DT);
        for (let i = 0; i < this.m_enemyTeam.TeamMembers.length; i++) {
          this.m_enemyTeam.TeamMembers[i].FixedUpdate(FIXED_DT);
        }
      }
    } else if (
      this.m_currentMode === LevelControllerMode.GamePlay &&
      !this.main.isPaused(PauseFlags.TimeOut | PauseFlags.Ai)
    ) {
      this.m_improvedAI?.fixedUpdate(FIXED_DT);
    }

    this.m_commentaryManager.i_update();

    let mouse_target_anim_speed = 0.3;

    if (this.m_currentMode === LevelControllerMode.GoalZoomOut) {
      this.main.uiPanelGame?._fadein.set_target_alpha(1);
      this._camera_focus_position.x = CurveAnimUtil.ApplyFrictionTick(
        this._camera_focus_position.x,
        this._goalzoomoutfocuspos.x,
        1 / 10.0
      );
      this._camera_focus_position.y = CurveAnimUtil.ApplyFrictionTick(
        this._camera_focus_position.y,
        this._goalzoomoutfocuspos.y,
        1 / 10.0
      );
      this._camera_focus_position.z = CurveAnimUtil.ApplyFrictionTick(
        this._camera_focus_position.z,
        this._goalzoomoutfocuspos.z,
        1 / 10.0
      );
      this.main.gameCamera?.SetTargetPos(this._camera_focus_position);
      this.main.gameCamera?.SetTargetZoom(300);
      this.m_enemyGoal.spawn_confetti(this);
      this.m_particles.i_update(this);
      this._control_manager.get_and_clear_pause_button_pressed();
      if (this.main.uiPanelGame?._fadein.is_transition_finished()) {
        this.ResetLevel();
        this.main.changeCurrentPanel(PanelIds.Tv);
      }
    } else if (this.m_currentMode === LevelControllerMode.GamePlay) {
      const ball_owner_team = this.get_footballer_team(
        this.nullableCurrentFootballerWithBall()
      );
      if (ball_owner_team !== Team.None) {
        this.__commentary_last_team_to_own_ball = ball_owner_team;
      }

      this._time_remaining_ms = Math.max(
        0,
        this._time_remaining_ms - FIXED_DT * 1000
      );
      if (this._time_remaining_ms <= 0) {
        this._control_manager.setThrowAimArmed(false);
        this.m_currentMode = LevelControllerMode.GoalZoomOut;
        this.main._current_repeat_reason = RepeatReason.Timeout;
        this.main.uiPanelGame?._chats.clear_messages();
        this.main.uiPanelGame?.show_popup_message(2);
        this._goalzoomoutfocuspos = this.main.gameCamera
          ? this.main.gameCamera.GetCurrentPosition()
          : { x: 0, y: -300, z: 0 };
        this._control_manager.i_update();
        return;
      }

      if (this.m_playerTeamFootballersWithBall.length === 0) {
        this._control_manager.setThrowAimArmed(false);
      }

      this.m_particles.i_update(this);

      if (this.m_playerTeamFootballersWithBall.length > 0) {
        const tar_pos = this.m_playerTeamFootballersWithBall[0].pos;
        this._camera_focus_position.x = CurveAnimUtil.ApplyFrictionTick(
          this._camera_focus_position.x,
          tar_pos.x,
          1 / 10.0
        );
        this._camera_focus_position.y = CurveAnimUtil.ApplyFrictionTick(
          this._camera_focus_position.y,
          tar_pos.y,
          1 / 10.0
        );
        this._camera_focus_position.z = CurveAnimUtil.ApplyFrictionTick(
          this._camera_focus_position.z,
          tar_pos.z || 0,
          1 / 10.0
        );
        this.main.gameCamera?.SetTargetPos(this._camera_focus_position);
        this.main.gameCamera?.SetTargetZoom(600);
        this.main.gameCamera?.SetManualOffset({ x: 0, y: 0, z: 0 });
      } else {
        this.main.gameCamera?.SetTargetPos(this._camera_focus_position);
        this.main.gameCamera?.SetTargetZoom(600);
        this.main.gameCamera?.SetManualOffset({ x: 0, y: 0, z: 0 });
        this._camera_control_pan();
      }

      mouse_target_anim_speed = 2.0;

      let skip_updates = false;
      if (this._control_manager._this_touch_is_double_tap) {
        this._try_gameplay_select_footballer = null;
      }

      if (
        this._control_manager._this_frame_touch_ended &&
        !this._control_manager._has_touch_activated_drag
      ) {
        const clicked_footballer = this.IsPointTouchFootballer(
          this._control_manager._last_world_touch_point,
          this.m_playerTeamFootballers
        );
        if (clicked_footballer != null) {
          if (this.m_playerTeamFootballersWithBall.length > 0) {
            if (!this._control_manager._this_touch_is_double_tap) {
              this._try_gameplay_select_footballer = clicked_footballer;
              this._try_gameplay_select_footballer_time = performance.now();
            }
          } else {
            skip_updates = true;
          }
        }
      }

      if (this._try_gameplay_select_footballer != null) {
        if (this._control_manager._this_touch_is_double_tap) {
          this._try_gameplay_select_footballer = null;
        } else if (
          !this._control_manager._is_touch_down &&
          performance.now() - this._try_gameplay_select_footballer_time >
            this._control_manager.getDoubleTapWindowMs()
        ) {
          this._try_gameplay_select_footballer = null;
          skip_updates = true;
        }
      }

      if (!skip_updates) {
        for (let i = this.m_looseBalls.length - 1; i >= 0; i--) {
          const itr = this.m_looseBalls[i];
          if (itr) itr.sim_update();
        }
        for (let i = this.m_playerTeamFootballers.length - 1; i >= 0; i--) {
          const itr = this.m_playerTeamFootballers[i];
          if (itr) itr.sim_update();
        }
        for (let i = 0; i < this.m_enemyTeamFootballers.length; i++) {
          const itr = this.m_enemyTeamFootballers[i];
          if (itr) itr.sim_update();
        }
      }

      if (
        this._control_manager.get_and_clear_pause_button_pressed() ||
        skip_updates
      ) {
        this.enterTimeout();
      }

      for (let i = this.m_looseBalls.length - 1; i >= 0; i--) {
        const itr = this.m_looseBalls[i];
        if (!itr) continue;
        if (this.m_enemyGoal.boxContainsPoint(itr.pos)) {
          this.blood_anim_at(itr.pos);
          this.m_looseBalls.splice(i, 1);
          this._enemy_goal_score(itr.pos);
          this.m_enemyGoal.play_eat_anim(40);
          this.main.audioController?.PlayEffect('sfx_checkpoint');
          continue;
        }
        if (this.m_playerGoal.boxContainsPoint(itr.pos)) {
          this.blood_anim_at(itr.pos);
          this.m_looseBalls.splice(i, 1);
          this._player_goal_score(itr.pos);
          this.m_playerGoal.play_eat_anim(40);
          this.main.uiPanelGame?._chats.clear_messages();
          this.main.audioController?.PlayEffect('sfx_checkpoint');
        }
      }

      this.m_bottomReferee.sim_update();
      this.m_topReferee.sim_update();
    } else if (this.m_currentMode === LevelControllerMode.Timeout) {
      this.main.gameCamera?.SetTargetPos(this._camera_focus_position);
      this.main.gameCamera?.SetManualOffset({ x: 0, y: 0, z: 0 });
      this.main.gameCamera?.SetTargetZoom(800);

      for (let i = 0; i < this.m_playerTeamFootballers.length; i++) {
        this.m_playerTeamFootballers[i].timeout_update();
      }

      this._keyboard_switch_timeout_selected_footballer();

      let force_untimeout = false;
      let beganOnTeammate = false;
      let handledTeammateAction = false;
      if (this._control_manager._this_frame_touch_begin) {
        const clicked_footballer = this.IsPointTouchFootballer(
          this._control_manager._last_world_touch_point,
          this.m_playerTeamFootballers
        );
        if (clicked_footballer != null) {
          this.m_timeoutSelectedFootballer = clicked_footballer;
          this._timeout_selected_by_key = false;
          beganOnTeammate = true;
          handledTeammateAction = true;
        } else if (this._timeout_selected_by_key && this.m_timeoutSelectedFootballer != null) {
          // Clicking destination on field after pressing 1-5 hotkey routes that teammate
          this.m_commentaryManager.notify_tutorial_command_issued();
          const click_pt = this.point_to_within_goallines_point(
            this.m_timeoutSelectedFootballer.pos,
            this._control_manager._last_world_touch_point
          );
          this.m_timeoutSelectedFootballer.CommandMoveTo(click_pt);
          this._timeout_selected_by_key = false;
          handledTeammateAction = true;
        } else {
          this.m_timeoutSelectedFootballer = null;
          this._timeout_selected_by_key = false;
        }
      } else {
        if (this.m_timeoutSelectedFootballer != null && !this._timeout_selected_by_key) {
          this.m_commentaryManager.notify_tutorial_command_issued();
          const click_pt = this.point_to_within_goallines_point(
            this.m_timeoutSelectedFootballer.pos,
            this._control_manager._last_world_touch_point
          );
          this.m_timeoutSelectedFootballer.CommandMoveTo(click_pt);
          this._control_manager._scroll_avg_vel = { x: 0, y: 0 };
          handledTeammateAction = true;
          if (!this._control_manager._is_touch_down) {
            this.m_timeoutSelectedFootballer = null;
          }
        } else {
          this._camera_control_pan();
        }
      }

      if (
        this._control_manager._this_frame_touch_ended &&
        !this._control_manager._has_touch_activated_drag &&
        !this._timeout_selected_by_key &&
        this.m_timeoutSelectedFootballer == null &&
        !beganOnTeammate &&
        !handledTeammateAction
      ) {
        force_untimeout = true;
      }

      if (
        this._control_manager.get_and_clear_pause_button_pressed() ||
        force_untimeout
      ) {
        this.exitTimeout();
      }
    } else if (this.m_currentMode === LevelControllerMode.Opening) {
      mouse_target_anim_speed = 2.0;
      this._control_manager.get_and_clear_pause_button_pressed();
      this._mouseTargetAlpha = 1.0;
      this.m_particles.i_update(this);

      this._countdown_ct -= FIXED_DT;
      if (this._countdown_ct < 4.0 && this._last_countdown_ct >= 4.0) {
        this.main.uiPanelGame?._chats.push_message('3...', 2);
        this.main.audioController?.PlayEffect('sfx_ready');
      } else if (this._countdown_ct < 3.0 && this._last_countdown_ct >= 3.0) {
        this.main.uiPanelGame?._chats.push_message('2...', 1);
        this.main.audioController?.PlayEffect('sfx_ready');
      } else if (this._countdown_ct < 2.0 && this._last_countdown_ct >= 2.0) {
        this.main.uiPanelGame?._chats.push_message('1...', 2);
        this.main.audioController?.PlayEffect('sfx_ready');
      }
      this._last_countdown_ct = this._countdown_ct;

      if (this.m_matchOpeningAnimIds.length === 0) {
        this.m_currentMode = LevelControllerMode.GamePlay;

        if (this.m_looseBalls.length > 0 && this.m_playerTeamFootballers.length > 0) {
          const lb = this.m_looseBalls[0];
          const throwDir = Util.vecNorm(
            Util.vecSub(this.m_playerTeamFootballers[0].pos, lb.pos)
          );
          lb.sim_initialize(lb.pos, { x: throwDir.x * 4.0, y: throwDir.y * 4.0 });
          this.main.uiPanelGame?.show_popup_message(0);
          this.main.audioController?.PlayEffect('sfx_go');
        }
        this.main.uiPanelGame?._chats.push_message(
          'And the match is underway!',
          1
        );
        this.m_enemyTeam?.StartMatch();
      }
    }

    // Mouse target reticle animation
    if (
      this._control_manager._this_frame_touch_begin ||
      this._control_manager._this_frame_touch_ended
    ) {
      this._mouse_target_ct = MOUSE_TARGET_CT_MAX;
    }

    const mouse_target_anim_t =
      (MOUSE_TARGET_CT_MAX - this._mouse_target_ct) / MOUSE_TARGET_CT_MAX;
    this._mouseTargetAlpha = Util.bezier_val_for_t(
      { x: 0, y: 1 },
      { x: 0, y: 1 },
      { x: 1, y: 1 },
      { x: 1, y: 0 },
      mouse_target_anim_t
    ).y;

    const scaleBezierY = Util.bezier_val_for_t(
      { x: 0, y: 1.5 },
      { x: 0, y: 0.5 },
      { x: 1, y: 1 },
      { x: 1, y: 0 },
      mouse_target_anim_t
    ).y;
    this._mouseTargetScale = Util.y_for_point_of_2pt_line(
      { x: 0, y: 50 },
      { x: 1, y: 75 },
      scaleBezierY
    );

    this._mouse_target_ct = Util.clamp(
      this._mouse_target_ct - CurveAnimUtil.GetDeltaTimeScale(),
      0,
      MOUSE_TARGET_CT_MAX
    );

    this._mouseTargetPos = {
      x: this._control_manager._last_world_touch_point.x,
      y: this._control_manager._last_world_touch_point.y,
      z: 0,
    };
    this._mouseTargetTheta += mouse_target_anim_speed * Util.dt_scale;

    this._control_manager.i_update();
  }

  _camera_control_pan() {
    let dx = 0;
    let dy = 0;

    if (
      this._control_manager._is_touch_down &&
      this._control_manager._has_touch_activated_drag
    ) {
      dx = -this._control_manager._scroll_frame_vel.x;
      dy = -this._control_manager._scroll_frame_vel.y;
    } else {
      dx = -this._control_manager._scroll_avg_vel.x;
      dy = -this._control_manager._scroll_avg_vel.y;
    }

    // Desktop WASD / Arrow camera pan when no player holds the ball or in Timeout
    const keysDown = this.main.inputState?.keysDown;
    if (keysDown) {
      const panSpeed = 12 * Util.dt_scale;
      if (keysDown.has('KeyA') || keysDown.has('ArrowLeft')) dx -= panSpeed;
      if (keysDown.has('KeyD') || keysDown.has('ArrowRight')) dx += panSpeed;
      if (keysDown.has('KeyW') || keysDown.has('ArrowUp')) dy += panSpeed;
      if (keysDown.has('KeyS') || keysDown.has('ArrowDown')) dy -= panSpeed;
    }

    if (dx !== 0 || dy !== 0) {
      const tmp_point = {
        x: this._camera_focus_position.x + dx,
        y: this._camera_focus_position.y + dy,
      };
      if (Util.boxContainsPoint(this.m_gameBounds, tmp_point)) {
        this._camera_focus_position.x = tmp_point.x;
        this._camera_focus_position.y = tmp_point.y;
      } else {
        const clamped = Util.boxClosestPoint(this.m_gameBounds, tmp_point);
        this._camera_focus_position.x = clamped.x;
        this._camera_focus_position.y = clamped.y;
      }
    }
  }

  point_to_within_goallines_point(start, click_pt) {
    let out = { x: click_pt.x, y: click_pt.y };
    if (out.x > this._right_goal_line.x) {
      const inter = Util.line_seg_intersection_pts(
        start,
        out,
        { x: this._right_goal_line.x, y: -9999 },
        { x: this._right_goal_line.x, y: 9999 }
      );
      if (!Number.isNaN(inter.x)) {
        out = inter;
      }
    } else if (out.x < this._left_goal_line.x) {
      const inter = Util.line_seg_intersection_pts(
        start,
        out,
        { x: this._left_goal_line.x, y: -9999 },
        { x: this._left_goal_line.x, y: 9999 }
      );
      if (!Number.isNaN(inter.x)) {
        out = inter;
      }
    }

    if (out.x > this._right_goal_line.x) {
      out.x = this._right_goal_line.x;
    } else if (out.x < this._left_goal_line.x) {
      out.x = this._left_goal_line.x;
    }
    return out;
  }

  CreateLooseBall(start, vel) {
    if (this._prev_ball_owner != null) {
      this._prev_ball_owner.Msg_LostBall();
      this._prev_ball_owner = null;
    }
    const lb = new LooseBall(this.main);
    lb.sim_initialize(start, vel);
    this.m_looseBalls.push(lb);
    return lb;
  }

  PickupLooseBall(looseball, tar) {
    const idx = this.m_looseBalls.indexOf(looseball);
    if (idx !== -1) this.m_looseBalls.splice(idx, 1);

    this.catch_particle_at(looseball.pos);

    if (this.get_footballer_team(tar) === Team.PlayerTeam) {
      this.m_playerTeamFootballersWithBall.push(tar);
      tar._current_mode = GenericFootballerMode.Idle;
      tar.set_wait_delay(15);
    } else {
      this.m_enemyTeamFootballersWithBall.push(tar);
      tar._current_mode = GenericFootballerMode.Idle;
      tar.set_wait_delay(15);
    }

    const new_ball_owner = tar.bot;
    if (this._prev_ball_owner != null) {
      this._prev_ball_owner.Msg_LostBall();
    }
    if (new_ball_owner) {
      new_ball_owner.Msg_GotBall();
    }
    this._prev_ball_owner = new_ball_owner;

    if (this.__commentary_last_team_to_own_ball === Team.PlayerTeam) {
      const tarTeam = this.get_footballer_team(tar);
      if (this.__commentary_last_team_to_own_ball === tarTeam) {
        this.m_commentaryManager.notify_event(CommentaryEvent.PassComplete);
      } else if (
        this.__commentary_last_team_to_own_ball !== tarTeam &&
        Math.hypot(looseball._vel.x, looseball._vel.y, looseball._vz) > 1
      ) {
        this.m_commentaryManager.notify_event(CommentaryEvent.Interception, true);
      }
    }
  }

  _createTeam(team) {
    return new TeamBase(this.main, team);
  }

  _createFootballer(team, pos, anims) {
    const footballer = new GenericFootballer(this.main);
    footballer.pos = { x: pos.x, y: pos.y, z: pos.z || 0 };
    footballer.sim_initialize(anims);

    const bot = new BotBase(this.main, footballer);
    footballer.bot = bot;

    if (team.Team === Team.PlayerTeam) {
      this.m_playerTeamFootballers.push(footballer);
    } else {
      this.m_enemyTeamFootballers.push(footballer);
    }
    return bot;
  }

  blood_anim_at(pos, reps = 32) {
    for (let i = 0; i < reps; i++) {
      const scale = Util.randRange(25, 100);
      const tmp = new RotateFadeOutSPParticle(BLOOD_SPRITE, {
        pos: { x: pos.x, y: pos.y, z: pos.z || 0 },
        ctmax: 35,
        scmax: scale,
        scmin: scale,
        alpha: [0.6, 0.0],
        vr: Util.randRange(-30, 30),
        vel: { x: Util.randRange(-3, 3), y: Util.randRange(0, 7) },
        gravity: 0.2,
        order: PARTICLE_ORDER,
      });
      this.m_particles.add_particle(tmp);
    }
  }

  ball_move_particle_at(pos, rotation) {
    const scale = Util.randRange(25, 100);
    const tmp = new RotateFadeOutSPParticle(BALL_TRAIL_SPRITE, {
      pos: {
        x: pos.x + Util.randRange(-10, 10),
        y: pos.y + Util.randRange(-10, 10),
        z: pos.z || 0,
      },
      ctmax: 35,
      scmax: scale,
      scmin: scale,
      alpha: [0.6, 0.0],
      vr: 0,
      selfRotation: rotation,
      vel: { x: Util.randRange(-2, 2), y: Util.randRange(-2, 2) },
      order: PARTICLE_ORDER,
    });
    this.m_particles.add_particle(tmp);
  }

  catch_particle_at(pos) {
    const tmp = new RotateFadeOutSPParticle(null, {
      pos: { x: pos.x, y: pos.y, z: pos.z || 0 },
      scmin: 25,
      scmax: 35,
      ctmax: 50,
      alpha: [0.8, 0.0],
      order: PARTICLE_ORDER,
    });
    tmp.set_sprite_animation(SpriteResourceDB._catch_anim, 4, false);
    this.m_particles.add_particle(tmp);
  }

  collision_particle_at(pos) {
    const tmp = new RotateFadeOutSPParticle(null, {
      pos: { x: pos.x, y: pos.y, z: pos.z || 0 },
      scmin: 25,
      scmax: 35,
      ctmax: 50,
      alpha: [0.8, 0.0],
      order: PARTICLE_ORDER,
    });
    tmp.set_sprite_animation(SpriteResourceDB._collision_anim, 4, false);
    this.m_particles.add_particle(tmp);
  }

  confetti_particle_at(pos) {
    const rnd = Util.randRange(0, 3);
    let color;
    if (rnd < 1) {
      color = [255 / 255, 40 / 255, 131 / 255];
    } else if (rnd < 2) {
      color = [255 / 255, 192 / 255, 40 / 255];
    } else {
      color = [202 / 255, 40 / 255, 255 / 255];
    }

    const tmp = new RotateFadeOutSPParticle(CONFETTI_SPRITE, {
      pos: { x: pos.x, y: pos.y, z: pos.z || 0 },
      scmin: 65,
      scmax: 65,
      selfRotation: Util.randRange(0, 360),
      ctmax: 100,
      alpha: [0.8, 0.0],
      vel: { x: Util.randRange(-2, 2), y: Util.randRange(5, 10) },
      vrx: Util.randRange(-30, 30),
      vr: Util.randRange(-30, 30),
      color,
      order: PARTICLE_ORDER,
    });
    this.m_particles.add_particle(tmp);
  }

  ref_notice_particle_at(pos) {
    const tmp = new RotateFadeOutSPParticle(REF_NOTICE_SPRITE, {
      pos: { x: pos.x, y: pos.y, z: pos.z || 0 },
      scmin: 80,
      scmax: 120,
      ctmax: 60,
      alpha: [0.8, 0.0],
      order: PARTICLE_ORDER,
    });
    tmp.set_scale(80);
    this.m_particles.add_particle(tmp);
  }

  IsPointTouchFootballer(pt, list) {
    for (let i = 0; i < list.length; i++) {
      if (list[i].ContainsPointClick(pt)) return list[i];
    }
    return null;
  }

  _keyboard_switch_timeout_selected_footballer() {
    const keysDown = this.main.inputState?.keysDown;
    if (!keysDown) return;

    let tar = -1;
    if (keysDown.has('Digit1')) tar = 0;
    if (keysDown.has('Digit2')) tar = 1;
    if (keysDown.has('Digit3')) tar = 2;
    if (keysDown.has('Digit4')) tar = 3;
    if (keysDown.has('Digit5')) tar = 4;

    if (tar !== -1 && tar < this.m_playerTeamFootballers.length) {
      this.m_timeoutSelectedFootballer = this.m_playerTeamFootballers[tar];
      this._timeout_selected_by_key = true;
    }
  }

  get_footballer_team(tar) {
    if (tar == null) return Team.None;
    if (this.m_playerTeamFootballers.includes(tar)) return Team.PlayerTeam;
    if (this.m_enemyTeamFootballers.includes(tar)) return Team.EnemyTeam;
    return Team.None;
  }

  footballer_has_ball(tar) {
    if (this.get_footballer_team(tar) === Team.PlayerTeam) {
      return this.m_playerTeamFootballersWithBall.includes(tar);
    }
    return this.m_enemyTeamFootballersWithBall.includes(tar);
  }

  nullableCurrentFootballerWithBall() {
    if (this.m_playerTeamFootballersWithBall.length > 0) {
      return this.m_playerTeamFootballersWithBall[0];
    }
    if (this.m_enemyTeamFootballersWithBall.length > 0) {
      return this.m_enemyTeamFootballersWithBall[0];
    }
    return null;
  }

  currentBallPosition() {
    const ball_holder = this.nullableCurrentFootballerWithBall();
    if (ball_holder != null) {
      return ball_holder.pos;
    }
    if (this.m_looseBalls.length > 0) {
      return this.m_looseBalls[0].pos;
    }
    return { x: 0, y: 0, z: 0 };
  }

  currentLooseBallVelocity() {
    if (this.m_looseBalls.length > 0) {
      const v = this.m_looseBalls[0]._vel;
      return { x: v.x, y: v.y, z: 0 };
    }
    return { x: 0, y: 0, z: 0 };
  }

  set_time_remaining_seconds(seconds) {
    this._time_remaining_ms = Math.max(0, seconds * 1000);
  }

  get_time_remaining_formatted() {
    const totalMs = Math.max(0, Math.floor(this._time_remaining_ms));
    const minutes = Math.floor(totalMs / 60000);
    const seconds = Math.floor((totalMs % 60000) / 1000);
    const millis = totalMs % 1000;
    const secStr = String(seconds).padStart(2, '0');
    const msStr = String(millis).padStart(3, '0');
    return `${minutes}:${secStr}:${msStr}`;
  }

  _enemy_goal_score(tar) {
    this._control_manager.setThrowAimArmed(false);
    this.main.saveManager?.recordGoal(true);
    if (this.main._current_level === GameLevel.Level1) {
      this.main._current_level = GameLevel.Level2;
      this.main.saveManager?.recordLevelReached(2);
    } else if (this.main._current_level === GameLevel.Level2) {
      this.main._current_level = GameLevel.Level3;
      this.main.saveManager?.recordLevelReached(3);
    } else {
      this.main._current_level = GameLevel.End;
      this.main.saveManager?.recordWin();
    }
    this._player_team_score++;

    this.m_currentMode = LevelControllerMode.GoalZoomOut;
    this.main._current_repeat_reason = RepeatReason.None;
    this.main.uiPanelGame?._chats.clear_messages();
    this.main.uiPanelGame?.show_popup_message(1);
    this._goalzoomoutfocuspos = { x: tar.x, y: tar.y, z: tar.z || 0 };
  }

  _player_goal_score(tar) {
    this._control_manager.setThrowAimArmed(false);
    this.main.saveManager?.recordGoal(false);
    this._enemy_team_score++;

    this.m_currentMode = LevelControllerMode.GoalZoomOut;
    this.main._current_repeat_reason = RepeatReason.ScoredOn;
    this.main.uiPanelGame?._chats.clear_messages();
    this.main.uiPanelGame?.show_popup_message(1);
    this._goalzoomoutfocuspos = { x: tar.x, y: tar.y, z: tar.z || 0 };
  }

  render(renderer) {
    // 1. Stadium field, stands, benches, fans, cheerleaders
    this.main.stadium?.render(renderer, { showMnmLogo: false });

    // 2. Monster goalposts
    this.m_playerGoal.render(renderer);
    this.m_enemyGoal.render(renderer);

    // 3. Tactical command & 3D Bezier throw paths
    this.m_pathRenderer.render(renderer);

    // 4. Footballers (player + enemy)
    for (let i = 0; i < this.m_playerTeamFootballers.length; i++) {
      this.m_playerTeamFootballers[i].render(renderer);
    }
    for (let i = 0; i < this.m_enemyTeamFootballers.length; i++) {
      this.m_enemyTeamFootballers[i].render(renderer);
    }

    // 5. Loose balls
    for (let i = 0; i < this.m_looseBalls.length; i++) {
      this.m_looseBalls[i].render(renderer);
    }

    // 6. Top & bottom referees
    this.m_topReferee.render(renderer);
    this.m_bottomReferee.render(renderer);

    // 7. Particles
    this.m_particles.render(renderer);

    // 8. Mouse target reticle
    if (this._mouseTargetAlpha > 0.01) {
      renderer.drawSprite({
        imgPath: MOUSE_TARGET_SPRITE,
        pos: this._mouseTargetPos,
        eulerDeg: [0, 0, this._mouseTargetTheta],
        scale: [this._mouseTargetScale, this._mouseTargetScale, 1],
        color: [0.5177, 0.9265, 0.6728, this._mouseTargetAlpha * 0.791],
        order: MOUSE_TARGET_ORDER,
      });
    }
  }
}

export default LevelController;
