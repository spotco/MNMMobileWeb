/**
 * Improved AI Controller for MNMMobileWeb.
 * Provides:
 *  1) Improved Blue Teammate AI (strictly overridden by player commands & Timeout routes)
 *  2) Level-Scaled Improved Red Enemy AI (Q1 Easy / Q2 Normal / Q4 Hard)
 *
 * When Improved AI is OFF, this module is completely inactive and Classic Unity C# AI runs untouched.
 */

import { Difficulty, FieldPosition, FIXED_DT, Team } from '../Constants.js';
import { GenericFootballerMode } from '../game/GenericFootballer.js';
import { Util } from '../Util.js';
import { BotState_Idle, BotState_TendGoal } from './BotStates.js';

export const ENEMY_TIER_CONFIG = Object.freeze({
  [Difficulty.Easy]: Object.freeze({
    tier: 1,
    label: 'Q1_Intro',
    maxSpeed: 185,
    maxForce: 260,
    leadPassFactor: 0.25,
    passCooldown: 1.4,
    pressurePassDist: 165,
    shootRange: 520,
    shotAccuracyJitter: 65,
    interceptLookahead: 0.25,
    markingTightness: 0.35,
    dribbleEvadeWeight: 0.45,
    goaliePredictFactor: 0.25,
    pressCount: 1,
    counterattackBoost: 0.0,
  }),
  [Difficulty.Normal]: Object.freeze({
    tier: 2,
    label: 'Q2_Tactical',
    maxSpeed: 205,
    maxForce: 360,
    leadPassFactor: 0.65,
    passCooldown: 0.85,
    pressurePassDist: 210,
    shootRange: 680,
    shotAccuracyJitter: 32,
    interceptLookahead: 0.6,
    markingTightness: 0.72,
    dribbleEvadeWeight: 0.8,
    goaliePredictFactor: 0.65,
    pressCount: 1,
    counterattackBoost: 0.5,
  }),
  [Difficulty.Hard]: Object.freeze({
    tier: 3,
    label: 'Q4_Championship',
    maxSpeed: 222,
    maxForce: 480,
    leadPassFactor: 0.95,
    passCooldown: 0.45,
    pressurePassDist: 255,
    shootRange: 840,
    shotAccuracyJitter: 12,
    interceptLookahead: 0.95,
    markingTightness: 1.0,
    dribbleEvadeWeight: 1.15,
    goaliePredictFactor: 1.0,
    pressCount: 2,
    counterattackBoost: 1.0,
  }),
});

const LEFT_GOAL_X = -1180.8;
const RIGHT_GOAL_X = 1180.8;
const GOAL_CENTER_Y = -360;
const BLUE_GOAL_TARGET_X = -1520;
const BLUE_GOAL_SHOOT_X = -1540;

const BLUE_MAX_SPEED_PER_TICK = 3.4;
const BLUE_ACCEL_PER_TICK = 0.45;
const BLUE_DEADZONE = 22;
const TEAMMATE_SEP_DIST = 120;
const CARRIER_SEP_DIST = 150;
const HARD_MIN_TEAMMATE_DIST = 88;
const HARD_MIN_CARRIER_DIST = 104;
const SETTLE_HYSTERESIS = 18;
const ROLE_SWITCH_HYSTERESIS = 85;
const FACING_BALL_DEADBAND = 35;

const URGENT_ROLES = new Set([
  'ChaseLooseBall',
  'PressCarrier',
  'PressBlueCarrier',
  'InterceptLooseBall',
  'InterceptPass',
  'KeeperIntercept',
  'DribbleAttack',
]);

const BLUE_SUPPORT_LANES = [-130, -590, -360];
const RED_SUPPORT_LANES = [-140, -580, -360, -250];
const SHOT_TARGET_YS = [-210, -360, -510];

function dist2D(a, b) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function segmentClearance(a, b, opponents, excludeSet = null) {
  let minD = Infinity;
  for (let i = 0; i < opponents.length; i++) {
    const opp = opponents[i];
    if (!opp || (excludeSet && excludeSet.has(opp))) continue;
    const dSq = Util.sqDistPointSegment(a, b, opp.pos);
    const d = Math.sqrt(dSq);
    if (d < minD) minD = d;
  }
  return minD;
}

function nearestOpponentDist(pos, opponents) {
  let minD = Infinity;
  for (let i = 0; i < opponents.length; i++) {
    const opp = opponents[i];
    if (!opp) continue;
    const d = dist2D(pos, opp.pos);
    if (d < minD) minD = d;
  }
  return minD;
}

function getSafeMinBounds(lc, inset = 20) {
  const b = lc.m_minGameBounds || {
    minX: -1283,
    maxX: 1228,
    minY: -733,
    maxY: 1,
  };
  return {
    minX: b.minX + inset,
    maxX: b.maxX - inset,
    minY: b.minY + inset,
    maxY: b.maxY - inset,
  };
}

function clampToBounds(pt, b) {
  return {
    x: Util.clamp(pt.x, b.minX, b.maxX),
    y: Util.clamp(pt.y, b.minY, b.maxY),
  };
}

function stepWithinBounds(pos, stepX, stepY, b, maxReturnStep = 4.0) {
  let nx = pos.x + stepX;
  let ny = pos.y + stepY;

  if (pos.x < b.minX) {
    nx = Math.min(b.minX, Math.max(pos.x, pos.x + Math.max(stepX, maxReturnStep)));
  } else if (pos.x > b.maxX) {
    nx = Math.max(b.maxX, Math.min(pos.x, pos.x + Math.min(stepX, -maxReturnStep)));
  } else {
    nx = Util.clamp(nx, b.minX, b.maxX);
  }

  if (pos.y < b.minY) {
    ny = Math.min(b.minY, Math.max(pos.y, pos.y + Math.max(stepY, maxReturnStep)));
  } else if (pos.y > b.maxY) {
    ny = Math.max(b.maxY, Math.min(pos.y, pos.y + Math.min(stepY, -maxReturnStep)));
  } else {
    ny = Util.clamp(ny, b.minY, b.maxY);
  }

  return { x: nx, y: ny };
}

function computeTeammateSeparation(
  self,
  teammates,
  ownCarrier,
  target = null,
  safeBounds = null,
  baseDist = TEAMMATE_SEP_DIST,
  carrierDist = CARRIER_SEP_DIST
) {
  let sx = 0;
  let sy = 0;
  const toTargetX = target ? target.x - self.pos.x : 0;
  const toTargetY = target ? target.y - self.pos.y : 0;
  const toTargetLen = Math.hypot(toTargetX, toTargetY);
  const tDirX = toTargetLen > 1 ? toTargetX / toTargetLen : 0;
  const tDirY = toTargetLen > 1 ? toTargetY / toTargetLen : 0;

  for (let i = 0; i < teammates.length; i++) {
    const mate = teammates[i];
    if (!mate || mate === self) continue;
    const dx = self.pos.x - mate.pos.x;
    const dy = self.pos.y - mate.pos.y;
    const d = Math.hypot(dx, dy);
    const minReq = mate === ownCarrier ? carrierDist : baseDist;
    if (d < minReq) {
      let nx;
      let ny;
      if (d < 0.001) {
        const ang = ((self._id || 1) * 2.39996) % (Math.PI * 2);
        nx = Math.cos(ang);
        ny = Math.sin(ang);
      } else {
        nx = dx / d;
        ny = dy / d;
      }
      const ratio = (minReq - d) / minReq;
      const strength = ratio * ratio * 2.4 + ratio * 0.9;
      sx += nx * strength;
      sy += ny * strength;

      // Add consistent tangential slide when heading toward/through a teammate so we curve smoothly around
      if (toTargetLen > 18) {
        const blockingDot = -(nx * tDirX + ny * tDirY);
        if (blockingDot > 0.25) {
          let side = (self._id || 0) < (mate._id || 0) ? 1 : -1;
          let tx = -ny * side;
          let ty = nx * side;
          // Prefer sliding away from a nearby wall instead of into it
          if (safeBounds) {
            const nearTop = self.pos.y > safeBounds.maxY - 60;
            const nearBot = self.pos.y < safeBounds.minY + 60;
            if ((nearTop && ty > 0) || (nearBot && ty < 0)) {
              tx = -tx;
              ty = -ty;
            }
          }
          const slide = ratio * blockingDot * 1.1;
          sx += tx * slide;
          sy += ty * slide;
        }
      }
    }
  }
  return { x: sx, y: sy };
}

function guardAgainstTeammateBump(self, stepX, stepY, teammates, ownCarrier) {
  let vx = stepX;
  let vy = stepY;
  const smoothBand = 24;
  for (let i = 0; i < teammates.length; i++) {
    const mate = teammates[i];
    if (!mate || mate === self) continue;
    const minDist = mate === ownCarrier ? HARD_MIN_CARRIER_DIST : HARD_MIN_TEAMMATE_DIST;
    const curDx = self.pos.x - mate.pos.x;
    const curDy = self.pos.y - mate.pos.y;
    const curD = Math.hypot(curDx, curDy);
    if (curD >= minDist + smoothBand) continue;

    const nx = curD > 0.001 ? curDx / curD : 1;
    const ny = curD > 0.001 ? curDy / curD : 0;
    const inward = vx * nx + vy * ny;

    if (inward < 0) {
      // Continuously damp inward velocity across [minDist, minDist + smoothBand] so there is zero on/off chatter
      const blockFactor = Util.clamp((minDist + smoothBand - curD) / smoothBand, 0, 1);
      vx -= nx * inward * blockFactor;
      vy -= ny * inward * blockFactor;
    }

    // Hard safety cap so discrete step never penetrates inside minDist (80px collider diameter)
    const nextDx = self.pos.x + vx - mate.pos.x;
    const nextDy = self.pos.y + vy - mate.pos.y;
    const nextD = Math.hypot(nextDx, nextDy);
    if (nextD < minDist && nextD < curD) {
      const remInward = vx * nx + vy * ny;
      if (remInward < 0) {
        vx -= nx * remInward;
        vy -= ny * remInward;
      }
    }
  }
  return { x: vx, y: vy };
}

function pickBestOpenSpot(
  anchor,
  carrierPos,
  opponents,
  teammates,
  self,
  reservedTargets,
  safeBounds,
  prevTarget = null
) {
  const offsetsX = [-90, 0, 90];
  const offsetsY = [-70, 0, 70];
  const candidates = [];
  for (let ix = 0; ix < offsetsX.length; ix++) {
    for (let iy = 0; iy < offsetsY.length; iy++) {
      candidates.push(
        clampToBounds(
          { x: anchor.x + offsetsX[ix], y: anchor.y + offsetsY[iy] },
          safeBounds
        )
      );
    }
  }
  if (prevTarget) {
    candidates.push(clampToBounds(prevTarget, safeBounds));
  }

  let best = clampToBounds(anchor, safeBounds);
  let bestScore = -Infinity;

  for (let c = 0; c < candidates.length; c++) {
    const cand = candidates[c];
    const oppDist = Math.min(nearestOpponentDist(cand, opponents), 360);
    const passClear = carrierPos
      ? Math.min(segmentClearance(carrierPos, cand, opponents), 220)
      : 160;

    let teamPenalty = 0;
    for (let t = 0; t < teammates.length; t++) {
      const mate = teammates[t];
      if (!mate || mate === self) continue;
      const d = dist2D(cand, mate.pos);
      if (d < 155) {
        teamPenalty += (155 - d) * 3.5;
      }
    }
    for (let r = 0; r < reservedTargets.length; r++) {
      const d = dist2D(cand, reservedTargets[r]);
      if (d < 185) {
        teamPenalty += (185 - d) * 2.5;
      }
    }

    const anchorDrift = dist2D(cand, anchor) * 0.22;
    let stabilityBonus = 0;
    if (prevTarget) {
      const prevDist = dist2D(cand, prevTarget);
      if (prevDist < 65) {
        stabilityBonus = (1 - prevDist / 65) * 55;
      }
    }
    const score = oppDist * 1.15 + passClear * 1.35 + stabilityBonus - teamPenalty - anchorDrift;
    if (score > bestScore) {
      bestScore = score;
      best = cand;
    }
  }
  return best;
}

export class ImprovedAIController {
  constructor(main) {
    this.main = main;
    this._playerRoles = [];
    this._enemyRoles = [];
    this._carrierPassTimer = 0;
    this._keeperHoldTimer = 0;
    this._lastEnemyCarrier = null;
    this._smoothTargets = new Map();
    this._lastBluePresser = null;
    this._lastBlueChaser = null;
    this._lastBlueGuard = null;
    this._lastBlueMarkTargets = new Map();
    this._lastRedPressers = new Set();
    this._lastRedChaser = null;
    this._lastRedCover = null;
    this._lastRedMarkTargets = new Map();
    this._keeperIntercepting = false;
    this._stats = {
      enemyPasses: 0,
      enemyShots: 0,
      blueSupportTicks: 0,
      blueLooseChases: 0,
      bluePressTicks: 0,
    };
  }

  reset() {
    this._playerRoles = [];
    this._enemyRoles = [];
    this._carrierPassTimer = 0;
    this._keeperHoldTimer = 0;
    this._lastEnemyCarrier = null;
    this._smoothTargets.clear();
    this._lastBluePresser = null;
    this._lastBlueChaser = null;
    this._lastBlueGuard = null;
    this._lastBlueMarkTargets.clear();
    this._lastRedPressers.clear();
    this._lastRedChaser = null;
    this._lastRedCover = null;
    this._lastRedMarkTargets.clear();
    this._keeperIntercepting = false;
    this._stats = {
      enemyPasses: 0,
      enemyShots: 0,
      blueSupportTicks: 0,
      blueLooseChases: 0,
      bluePressTicks: 0,
    };
    const lc = this.main.levelController;
    if (lc) {
      for (let i = 0; i < lc.m_playerTeamFootballers.length; i++) {
        const f = lc.m_playerTeamFootballers[i];
        if (f) {
          if (f._aiVel) {
            f._aiVel.x = 0;
            f._aiVel.y = 0;
          }
          f._aiSettled = false;
        }
      }
      for (let i = 0; i < lc.m_enemyTeamFootballers.length; i++) {
        const f = lc.m_enemyTeamFootballers[i];
        if (f) f._aiSettled = false;
      }
    }
  }

  _smoothTargetFor(f, rawTarget, role) {
    const prev = this._smoothTargets.get(f);
    const alpha = URGENT_ROLES.has(role) ? 0.55 : 0.18;
    if (!prev) {
      const next = { x: rawTarget.x, y: rawTarget.y, role };
      this._smoothTargets.set(f, next);
      return next;
    }
    if (prev.role !== role) {
      f._aiSettled = false;
    }
    prev.x = Util.lerp(prev.x, rawTarget.x, alpha);
    prev.y = Util.lerp(prev.y, rawTarget.y, alpha);
    prev.role = role;
    return prev;
  }

  getEnemyTierConfig() {
    const diff = this.main.levelController?.CurrentDifficulty || Difficulty.Easy;
    return ENEMY_TIER_CONFIG[diff] || ENEMY_TIER_CONFIG[Difficulty.Easy];
  }

  restoreClassicAI() {
    const lc = this.main.levelController;
    if (lc) {
      for (let i = 0; i < lc.m_playerTeamFootballers.length; i++) {
        const f = lc.m_playerTeamFootballers[i];
        if (f && f._aiVel) {
          f._aiVel.x = 0;
          f._aiVel.y = 0;
        }
      }
      if (lc.m_enemyTeam && lc.m_enemyTeam.TeamMembers) {
        for (let i = 0; i < lc.m_enemyTeam.TeamMembers.length; i++) {
          const bot = lc.m_enemyTeam.TeamMembers[i];
          if (!bot) continue;
          if (bot.Steering) {
            bot.Steering._maxSpeed = 200.0;
            bot.Steering._maxForce = 100.0;
            bot.Steering._currentVelocity = { x: 0, y: 0, z: 0 };
            bot.Steering.AllOff();
          }
          if (bot.FieldPosition === FieldPosition.Keeper) {
            bot.ChangeState(BotState_TendGoal.Instance);
          } else {
            bot.ChangeState(BotState_Idle.Instance);
          }
        }
      }
    }
    this._playerRoles = [];
    this._enemyRoles = [];
    this._carrierPassTimer = 0;
    this._keeperHoldTimer = 0;
    this._lastEnemyCarrier = null;
    this._smoothTargets.clear();
    this._lastBluePresser = null;
    this._lastBlueChaser = null;
    this._lastBlueGuard = null;
    this._lastBlueMarkTargets.clear();
    this._lastRedPressers.clear();
    this._lastRedChaser = null;
    this._lastRedCover = null;
    this._lastRedMarkTargets.clear();
    this._keeperIntercepting = false;
  }

  getTelemetry() {
    const cfg = this.getEnemyTierConfig();
    return {
      enabled: this.main.isImprovedAI(),
      enemyTier: cfg.tier,
      enemyTierLabel: cfg.label,
      enemyConfig: { ...cfg },
      stats: { ...this._stats },
      playerRoles: this._playerRoles.map((r) => ({ ...r })),
      enemyRoles: this._enemyRoles.map((r) => ({ ...r })),
    };
  }

  fixedUpdate(dt = FIXED_DT) {
    const lc = this.main.levelController;
    if (!lc) return;
    this._updatePlayerTeamAI(dt);
    this._updateEnemyTeamAI(dt);
  }

  // =========================================================================
  // A. IMPROVED BLUE TEAMMATE AI (strictly overridden by player commands)
  // =========================================================================
  _updatePlayerTeamAI(_dt) {
    const lc = this.main.levelController;
    const blues = lc.m_playerTeamFootballers || [];
    const reds = lc.m_enemyTeamFootballers || [];
    const safeBounds = getSafeMinBounds(lc, 20);
    const ballPos = lc.currentBallPosition();
    const ballVel = lc.currentLooseBallVelocity();
    const looseBall = lc.m_looseBalls.length > 0 ? lc.m_looseBalls[0] : null;
    const blueCarrier =
      lc.m_playerTeamFootballersWithBall.length > 0
        ? lc.m_playerTeamFootballersWithBall[0]
        : null;
    const redCarrier =
      lc.m_enemyTeamFootballersWithBall.length > 0
        ? lc.m_enemyTeamFootballersWithBall[0]
        : null;

    const roles = new Array(blues.length);
    const eligible = [];

    // Strict Override Rule check FIRST for every Blue footballer
    for (let i = 0; i < blues.length; i++) {
      const f = blues[i];
      if (!f._aiVel) f._aiVel = { x: 0, y: 0 };

      if (lc.footballer_has_ball(f)) {
        f._aiVel.x = 0;
        f._aiVel.y = 0;
        roles[i] = { idx: i, role: 'PlayerBallCarrier' };
        continue;
      }

      if (f._has_command_move_to_point) {
        f._aiVel.x = 0;
        f._aiVel.y = 0;
        roles[i] = { idx: i, role: 'PlayerCommand' };
        continue;
      }

      if (
        f._current_mode === GenericFootballerMode.Stunned ||
        f._current_mode === GenericFootballerMode.MoveBackIntoBounds ||
        f._current_mode === GenericFootballerMode.CatchWait ||
        !Util.boxContainsPoint(lc.m_gameBounds, f.pos)
      ) {
        f._aiVel.x = 0;
        f._aiVel.y = 0;
        f._aiSettled = false;
        roles[i] = { idx: i, role: f._current_mode };
        continue;
      }

      if (f._playerCommandHoldCt > 0) {
        f._playerCommandHoldCt = Math.max(0, f._playerCommandHoldCt - Util.dt_scale);
        const looseNear = looseBall && dist2D(f.pos, looseBall.pos) <= 240;
        if (!looseNear) {
          f._aiVel.x = 0;
          f._aiVel.y = 0;
          roles[i] = { idx: i, role: 'CommandHold' };
          continue;
        }
      }

      eligible.push({ idx: i, f });
    }

    if (eligible.length === 0) {
      this._playerRoles = roles;
      return;
    }

    const targets = new Map(); // footballer -> { target, role, deadzone, speedScale }

    if (blueCarrier) {
      // --- BLUE OFFENSE ---
      const safetyEntry = this._pickDeepestBlue(eligible, true);
      if (safetyEntry) {
        const safetyTarget = clampToBounds(
          {
            x: Util.clamp(blueCarrier.pos.x - 280, -760, 320),
            y: Util.clamp(Util.lerp(GOAL_CENTER_Y, blueCarrier.pos.y, 0.45), -610, -110),
          },
          safeBounds
        );
        targets.set(safetyEntry.f, {
          target: safetyTarget,
          role: 'SafetyGuard',
          deadzone: BLUE_DEADZONE,
          speedScale: 0.95,
        });
      }

      const runners = eligible.filter((e) => !safetyEntry || e.f !== safetyEntry.f);
      // Sort distinct lanes to spread away from carrier's Y
      const sortedLanes = BLUE_SUPPORT_LANES.slice().sort(
        (a, b) => Math.abs(b - blueCarrier.pos.y) - Math.abs(a - blueCarrier.pos.y)
      );
      const reserved = [];
      const usedLanes = new Set();

      // Match each runner to best distinct lane minimizing travel while spreading out
      for (let r = 0; r < runners.length; r++) {
        const entry = runners[r];
        let chosenLane = sortedLanes[r % sortedLanes.length];
        if (usedLanes.size < sortedLanes.length) {
          let bestLane = sortedLanes[0];
          let bestLaneScore = -Infinity;
          for (let l = 0; l < sortedLanes.length; l++) {
            const laneY = sortedLanes[l];
            if (usedLanes.has(laneY)) continue;
            const spreadFromCarrier = Math.abs(laneY - blueCarrier.pos.y);
            const closenessToPlayer = Math.abs(laneY - entry.f.pos.y);
            const score = spreadFromCarrier * 0.7 - closenessToPlayer * 0.45;
            if (score > bestLaneScore) {
              bestLaneScore = score;
              bestLane = laneY;
            }
          }
          chosenLane = bestLane;
          usedLanes.add(chosenLane);
        }

        const isWing = chosenLane !== GOAL_CENTER_Y;
        const xAdvance = isWing ? (r % 2 === 0 ? 440 : 350) : 300;
        const anchor = {
          x: Util.clamp(blueCarrier.pos.x + xAdvance, -320, 1060),
          y: chosenLane,
        };
        const spot = pickBestOpenSpot(
          anchor,
          blueCarrier.pos,
          reds,
          blues,
          entry.f,
          reserved,
          safeBounds,
          this._smoothTargets.get(entry.f)
        );
        reserved.push(spot);
        targets.set(entry.f, {
          target: spot,
          role: isWing ? 'WingRun' : 'PassSupport',
          deadzone: BLUE_DEADZONE,
          speedScale: 1.0,
        });
      }
    } else if (redCarrier) {
      // --- BLUE DEFENSE ---
      const guardEntry = this._pickDeepestBlue(eligible, true);
      if (guardEntry) {
        const guardX = Util.clamp(
          -900 + Math.max(0, (redCarrier.pos.x + 1180) * 0.22),
          -900,
          -560
        );
        const tLine =
          Math.abs(redCarrier.pos.x - LEFT_GOAL_X) > 1
            ? Util.clamp((guardX - LEFT_GOAL_X) / (redCarrier.pos.x - LEFT_GOAL_X), 0, 1)
            : 0.2;
        const guardY = Util.clamp(
          Util.lerp(GOAL_CENTER_Y, redCarrier.pos.y, 0.55 + tLine * 0.25),
          -540,
          -180
        );
        targets.set(guardEntry.f, {
          target: clampToBounds({ x: guardX, y: guardY }, safeBounds),
          role: 'GoalGuard',
          deadzone: 18,
          speedScale: 1.0,
        });
      }

      const defenders = eligible.filter((e) => !guardEntry || e.f !== guardEntry.f);
      let presserEntry = null;
      if (defenders.length > 0) {
        let bestScore = Infinity;
        for (let i = 0; i < defenders.length; i++) {
          const d = dist2D(defenders[i].f.pos, redCarrier.pos);
          const bonus = defenders[i].f === this._lastBluePresser ? ROLE_SWITCH_HYSTERESIS : 0;
          const score = d - bonus;
          if (score < bestScore) {
            bestScore = score;
            presserEntry = defenders[i];
          }
        }
      }
      this._lastBluePresser = presserEntry ? presserEntry.f : null;

      if (presserEntry) {
        const carrierVel = redCarrier.get_calculated_velocity();
        const pressTarget = clampToBounds(
          {
            x: redCarrier.pos.x + carrierVel.x * 10,
            y: redCarrier.pos.y + carrierVel.y * 10,
          },
          safeBounds
        );
        targets.set(presserEntry.f, {
          target: pressTarget,
          role: 'PressCarrier',
          deadzone: 8,
          speedScale: 1.0,
        });
      }

      const markers = defenders.filter((e) => !presserEntry || e.f !== presserEntry.f);
      if (markers.length > 0) {
        // Candidate Red receivers (non-carrier, non-keeper first)
        const redReceivers = reds
          .filter((r) => r !== redCarrier && r.bot?.FieldPosition !== FieldPosition.Keeper)
          .sort((a, b) => a.pos.x - b.pos.x); // furthest left (most dangerous) first
        const claimed = new Set();

        for (let i = 0; i < markers.length; i++) {
          const m = markers[i];
          let targetRed = null;
          let bestScore = Infinity;
          const prevMarked = this._lastBlueMarkTargets.get(m.f);
          for (let j = 0; j < redReceivers.length; j++) {
            const rr = redReceivers[j];
            if (claimed.has(rr)) continue;
            const bonus = rr === prevMarked ? ROLE_SWITCH_HYSTERESIS : 0;
            const d = dist2D(m.f.pos, rr.pos) + (rr.pos.x + 1200) * 0.25 - bonus;
            if (d < bestScore) {
              bestScore = d;
              targetRed = rr;
            }
          }
          if (targetRed) {
            claimed.add(targetRed);
            this._lastBlueMarkTargets.set(m.f, targetRed);
            const markPos = clampToBounds(
              {
                x: Util.lerp(targetRed.pos.x, redCarrier.pos.x, 0.28) - 25,
                y: Util.lerp(targetRed.pos.y, redCarrier.pos.y, 0.28),
              },
              safeBounds
            );
            targets.set(m.f, {
              target: markPos,
              role: 'MarkReceiver',
              deadzone: BLUE_DEADZONE,
              speedScale: 0.96,
            });
          } else {
            const fallback = clampToBounds(
              {
                x: Util.clamp(redCarrier.pos.x - 240, -960, 200),
                y: i % 2 === 0 ? -200 : -520,
              },
              safeBounds
            );
            targets.set(m.f, {
              target: fallback,
              role: 'MarkReceiver',
              deadzone: BLUE_DEADZONE,
              speedScale: 0.92,
            });
          }
        }
      }
    } else {
      // --- LOOSE BALL ---
      // Compute velocity-predicted intercept per candidate and find closest uncommanded Blue
      let closestChaser = null;
      let closestChaserDist = Infinity;
      let closestChaserScore = Infinity;
      let closestIntercept = clampToBounds(ballPos, safeBounds);

      for (let i = 0; i < eligible.length; i++) {
        const e = eligible[i];
        const d = dist2D(e.f.pos, ballPos);
        const lead = Util.clamp(d / 9, 0, 24);
        const intercept = clampToBounds(
          {
            x: ballPos.x + ballVel.x * lead,
            y: ballPos.y + ballVel.y * lead,
          },
          safeBounds
        );
        const dInt = dist2D(e.f.pos, intercept);
        const bonus = e.f === this._lastBlueChaser ? ROLE_SWITCH_HYSTERESIS : 0;
        const score = dInt - bonus;
        if (score < closestChaserScore) {
          closestChaserScore = score;
          closestChaserDist = dInt;
          closestChaser = e;
          closestIntercept = intercept;
        }
      }
      this._lastBlueChaser = closestChaser ? closestChaser.f : null;

      // Check if a PlayerCommand-controlled Blue is already closer & heading straight at the ball
      let commandedCloserChaser = false;
      for (let i = 0; i < blues.length; i++) {
        const b = blues[i];
        if (!b._has_command_move_to_point) continue;
        const distB = dist2D(b.pos, ballPos);
        if (distB < closestChaserDist + 40) {
          const toCmd = Util.vecNorm(Util.vecSub(b._command_move_to_point, b.pos));
          const toBall = Util.vecNorm(Util.vecSub(ballPos, b.pos));
          if (Util.vecDot(toCmd, toBall) > 0.72 || dist2D(b._command_move_to_point, ballPos) < 110) {
            commandedCloserChaser = true;
            break;
          }
        }
      }

      let assignedChaser = null;
      if (!commandedCloserChaser && closestChaser) {
        assignedChaser = closestChaser;
        targets.set(assignedChaser.f, {
          target: closestIntercept,
          role: 'ChaseLooseBall',
          deadzone: 8,
          speedScale: 1.0,
        });
      }

      const remaining = eligible.filter((e) => !assignedChaser || e.f !== assignedChaser.f);
      const guardEntry = this._pickDeepestBlue(remaining, true);
      if (guardEntry) {
        const guardTarget = clampToBounds(
          {
            x: Util.clamp(-880 + Math.max(0, (ballPos.x + 1180) * 0.22), -880, -540),
            y: Util.clamp(Util.lerp(GOAL_CENTER_Y, ballPos.y, 0.55), -540, -180),
          },
          safeBounds
        );
        targets.set(guardEntry.f, {
          target: guardTarget,
          role: 'GoalGuard',
          deadzone: 18,
          speedScale: 0.95,
        });
      }

      const supporters = remaining.filter((e) => !guardEntry || e.f !== guardEntry.f);
      const reserved = [];
      for (let i = 0; i < supporters.length; i++) {
        const laneY = BLUE_SUPPORT_LANES[i % BLUE_SUPPORT_LANES.length];
        const anchor = {
          x: Util.clamp(ballPos.x + 220 + i * 90, -550, 920),
          y: laneY,
        };
        const spot = pickBestOpenSpot(
          anchor,
          ballPos,
          reds,
          blues,
          supporters[i].f,
          reserved,
          safeBounds,
          this._smoothTargets.get(supporters[i].f)
        );
        reserved.push(spot);
        targets.set(supporters[i].f, {
          target: spot,
          role: 'SupportSpace',
          deadzone: BLUE_DEADZONE,
          speedScale: 0.95,
        });
      }
    }

    // Apply smooth movement + anti-bump separation for all assigned Blue teammates
    for (let i = 0; i < eligible.length; i++) {
      const { idx, f } = eligible[i];
      const plan = targets.get(f);
      if (!plan) {
        f._aiVel.x = 0;
        f._aiVel.y = 0;
        roles[idx] = { idx, role: 'Idle' };
        continue;
      }

      roles[idx] = { idx, role: plan.role };

      if (plan.role === 'ChaseLooseBall') {
        this._stats.blueLooseChases += 1;
      } else if (plan.role === 'PressCarrier') {
        this._stats.bluePressTicks += 1;
      } else {
        this._stats.blueSupportTicks += 1;
      }

      const smoothTarget = this._smoothTargetFor(f, plan.target, plan.role);
      this._moveBlueFootballer(
        f,
        smoothTarget,
        plan.deadzone,
        plan.speedScale,
        blues,
        blueCarrier,
        safeBounds,
        ballPos
      );
    }

    this._playerRoles = roles;
  }

  _pickDeepestBlue(entries, preferKeeper = true) {
    if (entries.length === 0) return null;
    if (preferKeeper) {
      for (let i = 0; i < entries.length; i++) {
        if (entries[i].f.bot?.FieldPosition === FieldPosition.Keeper) {
          this._lastBlueGuard = entries[i].f;
          return entries[i];
        }
      }
    }
    let deepest = entries[0];
    let bestScore = deepest.f.pos.x - (deepest.f === this._lastBlueGuard ? ROLE_SWITCH_HYSTERESIS : 0);
    for (let i = 1; i < entries.length; i++) {
      const score =
        entries[i].f.pos.x - (entries[i].f === this._lastBlueGuard ? ROLE_SWITCH_HYSTERESIS : 0);
      if (score < bestScore) {
        bestScore = score;
        deepest = entries[i];
      }
    }
    this._lastBlueGuard = deepest.f;
    return deepest;
  }

  _moveBlueFootballer(f, target, deadzone, speedScale, blues, blueCarrier, safeBounds, ballPos) {
    const dx = target.x - f.pos.x;
    const dy = target.y - f.pos.y;
    const dist = Math.hypot(dx, dy);

    const sep = computeTeammateSeparation(f, blues, blueCarrier, target, safeBounds);
    const sepMag = Math.hypot(sep.x, sep.y);
    const hasSep = sepMag > 0.1;
    const hasStrongSep = sepMag > 0.35;

    // Hysteresis settle state prevents boundary chatter around deadzone
    if (f._aiSettled) {
      if (dist > deadzone + SETTLE_HYSTERESIS || hasStrongSep) {
        f._aiSettled = false;
      }
    } else if (dist <= deadzone && !hasStrongSep) {
      f._aiSettled = true;
    }

    const maxSpd = BLUE_MAX_SPEED_PER_TICK * speedScale;
    let desVx = 0;
    let desVy = 0;

    if (!f._aiSettled && dist > deadzone * 0.5) {
      const slowRadius = Math.max(95, deadzone * 3.5);
      const ramp = Util.clamp(
        (dist - deadzone * 0.5) / Math.max(1, slowRadius - deadzone * 0.5),
        0,
        1
      );
      const spd = maxSpd * ramp;
      desVx = (dx / dist) * spd;
      desVy = (dy / dist) * spd;
    }

    if (hasSep) {
      const sepGain = f._aiSettled ? 1.0 : 1.9;
      desVx += sep.x * sepGain;
      desVy += sep.y * sepGain;
      const mag = Math.hypot(desVx, desVy);
      if (mag > maxSpd) {
        desVx = (desVx / mag) * maxSpd;
        desVy = (desVy / mag) * maxSpd;
      }
    }

    if (f._aiSettled && !hasStrongSep) {
      f._aiVel.x *= 0.7;
      f._aiVel.y *= 0.7;
      if (Math.hypot(f._aiVel.x, f._aiVel.y) < 0.08) {
        f._aiVel.x = 0;
        f._aiVel.y = 0;
      }
      if (Math.abs(ballPos.x - f.pos.x) > FACING_BALL_DEADBAND) {
        f.set_facing_smooth(ballPos.x >= f.pos.x ? 1 : -1);
      }
      return;
    }

    // Smooth acceleration toward desired velocity
    const dvx = desVx - f._aiVel.x;
    const dvy = desVy - f._aiVel.y;
    const dvLen = Math.hypot(dvx, dvy);
    const maxAccel = BLUE_ACCEL_PER_TICK * Util.dt_scale;
    if (dvLen > maxAccel) {
      f._aiVel.x += (dvx / dvLen) * maxAccel;
      f._aiVel.y += (dvy / dvLen) * maxAccel;
    } else {
      f._aiVel.x = desVx;
      f._aiVel.y = desVy;
    }

    const rawStepX = f._aiVel.x * Util.dt_scale;
    const rawStepY = f._aiVel.y * Util.dt_scale;
    const guarded = guardAgainstTeammateBump(
      f,
      rawStepX,
      rawStepY,
      blues,
      blueCarrier
    );
    const dtInv = Util.dt_scale > 0.001 ? 1 / Util.dt_scale : 1;
    f._aiVel.x = Util.lerp(f._aiVel.x, guarded.x * dtInv, 0.5);
    f._aiVel.y = Util.lerp(f._aiVel.y, guarded.y * dtInv, 0.5);

    const nextPos = stepWithinBounds(
      f.pos,
      guarded.x,
      guarded.y,
      safeBounds,
      maxSpd
    );
    const movedX = nextPos.x - f.pos.x;
    f.pos.x = nextPos.x;
    f.pos.y = nextPos.y;

    if (Math.abs(movedX) > 0.55) {
      f.set_facing_smooth(movedX >= 0 ? 1 : -1);
    } else if (Math.abs(ballPos.x - f.pos.x) > FACING_BALL_DEADBAND) {
      f.set_facing_smooth(ballPos.x >= f.pos.x ? 1 : -1);
    }
  }

  // =========================================================================
  // B. LEVEL-SCALED IMPROVED ENEMY AI (Q1 Easy / Q2 Normal / Q4 Hard)
  // =========================================================================
  _updateEnemyTeamAI(dt) {
    const lc = this.main.levelController;
    const reds = lc.m_enemyTeamFootballers || [];
    const blues = lc.m_playerTeamFootballers || [];
    const cfg = this.getEnemyTierConfig();
    const safeMinBounds = getSafeMinBounds(lc, 12);
    const hardBounds = lc.m_gameBounds || {
      minX: -1617,
      maxX: 1614,
      minY: -775,
      maxY: 62,
    };

    const ballPos = lc.currentBallPosition();
    const ballVel = lc.currentLooseBallVelocity();
    const ballSpeed = Math.hypot(ballVel.x, ballVel.y);
    const looseBall = lc.m_looseBalls.length > 0 ? lc.m_looseBalls[0] : null;
    const redCarrier =
      lc.m_enemyTeamFootballersWithBall.length > 0
        ? lc.m_enemyTeamFootballersWithBall[0]
        : null;
    const blueCarrier =
      lc.m_playerTeamFootballersWithBall.length > 0
        ? lc.m_playerTeamFootballersWithBall[0]
        : null;

    if (redCarrier !== this._lastEnemyCarrier) {
      this._lastEnemyCarrier = redCarrier;
      this._carrierPassTimer = redCarrier ? Math.min(cfg.passCooldown * 0.35, 0.32) : 0;
      this._keeperHoldTimer = 0;
    } else if (redCarrier) {
      this._carrierPassTimer = Math.max(0, this._carrierPassTimer - dt);
      if (redCarrier.bot?.FieldPosition === FieldPosition.Keeper) {
        this._keeperHoldTimer += dt;
      }
    }

    const roles = new Array(reds.length);
    const fieldReds = [];
    let keeperEntry = null;

    for (let i = 0; i < reds.length; i++) {
      const f = reds[i];
      if (f.isStunned()) {
        if (f.bot?.Steering) {
          f.bot.Steering._currentVelocity = { x: 0, y: 0, z: 0 };
        }
        roles[i] = { idx: i, role: 'Stunned' };
        continue;
      }
      if (f.bot?.FieldPosition === FieldPosition.Keeper) {
        keeperEntry = { idx: i, f };
      } else {
        fieldReds.push({ idx: i, f });
      }
    }

    const plans = new Map(); // footballer -> { target, role, deadzone, evadeBlues }

    // --- 1. RED KEEPER ---
    let keeperIntercepting = false;
    if (keeperEntry) {
      const kf = keeperEntry.f;
      if (redCarrier === kf) {
        const pressure = nearestOpponentDist(kf.pos, blues);
        if (this._keeperHoldTimer >= 0.22 || pressure < 190) {
          const passTarget = this._selectBestRedPassTarget(kf, fieldReds, blues, true);
          if (passTarget) {
            this._throwRedLeadPass(kf, passTarget.f, cfg);
            this._stats.enemyPasses += 1;
            this._carrierPassTimer = cfg.passCooldown;
            this._keeperHoldTimer = 0;
          }
        }
        plans.set(kf, {
          target: { x: 960, y: Util.clamp(kf.pos.y, -520, -200) },
          role: 'KeeperDistribute',
          deadzone: 20,
          evadeBlues: false,
        });
      } else {
        const goalCenter = { x: RIGHT_GOAL_X, y: GOAL_CENTER_Y };
        const ballDistToGoal = dist2D(ballPos, goalCenter);
        const fetchRange = 460 + cfg.tier * 60;

        if (!looseBall) {
          this._keeperIntercepting = false;
        } else if (this._keeperIntercepting) {
          if (ballDistToGoal > fetchRange + 90) {
            this._keeperIntercepting = false;
          }
        } else if (ballDistToGoal <= fetchRange) {
          this._keeperIntercepting = true;
        }

        if (this._keeperIntercepting) {
          keeperIntercepting = true;
          const d = dist2D(kf.pos, ballPos);
          const lead = Util.clamp(d / 10, 0, 22) * cfg.interceptLookahead;
          const intercept = clampToBounds(
            {
              x: ballPos.x + ballVel.x * lead,
              y: ballPos.y + ballVel.y * lead,
            },
            safeMinBounds
          );
          plans.set(kf, {
            target: intercept,
            role: 'KeeperIntercept',
            deadzone: 8,
            evadeBlues: false,
          });
        } else {
          const gx = Util.clamp(
            920 - Math.max(0, (RIGHT_GOAL_X - ballPos.x) * 0.22),
            560,
            920
          );
          let gy = Util.clamp(Util.lerp(GOAL_CENTER_Y, ballPos.y, 0.72), -540, -180);

          if (looseBall && ballVel.x > 1.0 && ballPos.x < gx) {
            const tHit = (gx - ballPos.x) / ballVel.x;
            if (tHit > 0 && tHit < 100) {
              const predY = Util.clamp(ballPos.y + ballVel.y * tHit, -540, -180);
              const predBlend =
                Util.clamp((ballVel.x - 1.0) / 3.0, 0, 1) * cfg.goaliePredictFactor;
              gy = Util.lerp(gy, predY, predBlend);
            }
          }

          plans.set(kf, {
            target: { x: gx, y: gy },
            role: 'KeeperGuard',
            deadzone: 16,
            evadeBlues: false,
          });
        }
      }
    }

    // --- 2. RED FIELD PLAYERS ---
    if (redCarrier && redCarrier.bot?.FieldPosition !== FieldPosition.Keeper) {
      // RED OFFENSE (non-keeper holds ball)
      const carrierPlan = this._decideRedCarrierAction(
        redCarrier,
        fieldReds,
        blues,
        cfg,
        safeMinBounds
      );
      plans.set(redCarrier, carrierPlan);

      // Off-ball Red attackers/defenders form forward passing triangles
      const offBall = fieldReds.filter((e) => e.f !== redCarrier);
      const sortedLanes = RED_SUPPORT_LANES.slice().sort(
        (a, b) => Math.abs(b - redCarrier.pos.y) - Math.abs(a - redCarrier.pos.y)
      );
      const reserved = [];
      const usedLanes = new Set();

      for (let i = 0; i < offBall.length; i++) {
        const entry = offBall[i];
        let chosenLane = sortedLanes[i % sortedLanes.length];
        if (usedLanes.size < sortedLanes.length) {
          let bestLane = sortedLanes[0];
          let bestScore = -Infinity;
          for (let l = 0; l < sortedLanes.length; l++) {
            const ly = sortedLanes[l];
            if (usedLanes.has(ly)) continue;
            const s = Math.abs(ly - redCarrier.pos.y) * 0.65 - Math.abs(ly - entry.f.pos.y) * 0.45;
            if (s > bestScore) {
              bestScore = s;
              bestLane = ly;
            }
          }
          chosenLane = bestLane;
          usedLanes.add(chosenLane);
        }

        const pushForward = 240 + cfg.counterattackBoost * 210 + (i % 2) * 90;
        const anchor = {
          x: Util.clamp(redCarrier.pos.x - pushForward, -1040, 820),
          y: chosenLane,
        };
        const spot = pickBestOpenSpot(
          anchor,
          redCarrier.pos,
          blues,
          reds,
          entry.f,
          reserved,
          safeMinBounds,
          this._smoothTargets.get(entry.f)
        );
        reserved.push(spot);
        plans.set(entry.f, {
          target: spot,
          role: 'AttackTriangle',
          deadzone: 20,
          evadeBlues: false,
        });
      }
    } else if (redCarrier && redCarrier.bot?.FieldPosition === FieldPosition.Keeper) {
      // Keeper has ball: field players get open for distribution
      const reserved = [];
      for (let i = 0; i < fieldReds.length; i++) {
        const entry = fieldReds[i];
        const laneY = RED_SUPPORT_LANES[i % RED_SUPPORT_LANES.length];
        const anchor = {
          x: Util.clamp(480 - i * 240 - cfg.counterattackBoost * 160, -450, 780),
          y: laneY,
        };
        const spot = pickBestOpenSpot(
          anchor,
          redCarrier.pos,
          blues,
          reds,
          entry.f,
          reserved,
          safeMinBounds,
          this._smoothTargets.get(entry.f)
        );
        reserved.push(spot);
        plans.set(entry.f, {
          target: spot,
          role: 'AttackTriangle',
          deadzone: 20,
          evadeBlues: false,
        });
      }
    } else if (blueCarrier) {
      // --- RED DEFENSE (Blue holds ball) ---
      const activePressCount =
        cfg.pressCount >= 2 && ballPos.x > -250 ? 2 : 1;

      const sortedByCarrier = fieldReds
        .slice()
        .sort((a, b) => {
          const sa =
            dist2D(a.f.pos, blueCarrier.pos) -
            (this._lastRedPressers.has(a.f) ? ROLE_SWITCH_HYSTERESIS : 0);
          const sb =
            dist2D(b.f.pos, blueCarrier.pos) -
            (this._lastRedPressers.has(b.f) ? ROLE_SWITCH_HYSTERESIS : 0);
          return sa - sb;
        });

      const pressers = sortedByCarrier.slice(0, Math.min(activePressCount, sortedByCarrier.length));
      this._lastRedPressers = new Set(pressers.map((p) => p.f));
      const markers = sortedByCarrier.slice(pressers.length);
      const blueVel = blueCarrier.get_calculated_velocity();

      for (let i = 0; i < pressers.length; i++) {
        const p = pressers[i];
        const leadFrames = 12 * cfg.interceptLookahead;
        const sideOffset = i === 1 ? (p.f.pos.y >= blueCarrier.pos.y ? 55 : -55) : 0;
        const pressTarget = clampToBounds(
          {
            x: blueCarrier.pos.x + blueVel.x * leadFrames,
            y: blueCarrier.pos.y + blueVel.y * leadFrames + sideOffset,
          },
          safeMinBounds
        );
        plans.set(p.f, {
          target: pressTarget,
          role: 'PressBlueCarrier',
          deadzone: 6,
          evadeBlues: false,
        });
      }

      // Remaining field Red players mark open Blue receivers
      const blueReceivers = blues
        .filter((b) => b !== blueCarrier)
        .sort((a, b) => b.pos.x - a.pos.x); // furthest right (most dangerous) first
      const claimedBlues = new Set();

      for (let i = 0; i < markers.length; i++) {
        const m = markers[i];
        let targetBlue = null;
        let bestScore = Infinity;
        const prevMarkedBlue = this._lastRedMarkTargets.get(m.f);
        for (let j = 0; j < blueReceivers.length; j++) {
          const br = blueReceivers[j];
          if (claimedBlues.has(br)) continue;
          const bonus = br === prevMarkedBlue ? ROLE_SWITCH_HYSTERESIS : 0;
          const score = dist2D(m.f.pos, br.pos) - br.pos.x * 0.25 - bonus;
          if (score < bestScore) {
            bestScore = score;
            targetBlue = br;
          }
        }

        if (targetBlue) {
          claimedBlues.add(targetBlue);
          this._lastRedMarkTargets.set(m.f, targetBlue);
          const goalAnchor = { x: RIGHT_GOAL_X - 320, y: GOAL_CENTER_Y };
          const lanePoint = {
            x: Util.lerp(targetBlue.pos.x, blueCarrier.pos.x, 0.28),
            y: Util.lerp(targetBlue.pos.y, blueCarrier.pos.y, 0.28),
          };
          const cushionPoint = {
            x: Util.lerp(targetBlue.pos.x, goalAnchor.x, 0.35),
            y: Util.lerp(targetBlue.pos.y, goalAnchor.y, 0.3),
          };
          const markPos = clampToBounds(
            {
              x: Util.lerp(cushionPoint.x, lanePoint.x, cfg.markingTightness),
              y: Util.lerp(cushionPoint.y, lanePoint.y, cfg.markingTightness),
            },
            safeMinBounds
          );
          plans.set(m.f, {
            target: markPos,
            role: 'MarkBlueReceiver',
            deadzone: 18,
            evadeBlues: false,
          });
        } else {
          const coverPos = clampToBounds(
            {
              x: Util.clamp(blueCarrier.pos.x + 240, -280, 820),
              y: i % 2 === 0 ? -210 : -510,
            },
            safeMinBounds
          );
          plans.set(m.f, {
            target: coverPos,
            role: 'MarkBlueReceiver',
            deadzone: 20,
            evadeBlues: false,
          });
        }
      }
    } else {
      // --- RED LOOSE BALL ---
      let passInterceptor = null;
      let passInterceptPt = null;

      // On Q2/Q4, break to intercept fast loose passes near trajectory
      if (looseBall && cfg.tier >= 2 && ballSpeed > 2.0 && fieldReds.length > 0) {
        const endPt = {
          x: ballPos.x + ballVel.x * 38,
          y: ballPos.y + ballVel.y * 38,
        };
        let bestDist = 170;
        for (let i = 0; i < fieldReds.length; i++) {
          const e = fieldReds[i];
          const closest = Util.closestPtPointSegment(ballPos, endPt, e.f.pos);
          if (closest.t > 0.08 && closest.t < 0.98) {
            const perpD = dist2D(e.f.pos, closest.point);
            if (perpD < bestDist) {
              bestDist = perpD;
              passInterceptor = e;
              passInterceptPt = clampToBounds(closest.point, safeMinBounds);
            }
          }
        }
      }

      let primaryChaser = null;
      if (passInterceptor) {
        primaryChaser = passInterceptor;
        plans.set(passInterceptor.f, {
          target: passInterceptPt,
          role: 'InterceptPass',
          deadzone: 8,
          evadeBlues: false,
        });
      } else if (!keeperIntercepting && fieldReds.length > 0) {
        let bestScore = Infinity;
        let bestPt = clampToBounds(ballPos, safeMinBounds);
        for (let i = 0; i < fieldReds.length; i++) {
          const e = fieldReds[i];
          const d = dist2D(e.f.pos, ballPos);
          const lead = Util.clamp(d / 9, 0, 26) * cfg.interceptLookahead;
          const pt = clampToBounds(
            {
              x: ballPos.x + ballVel.x * lead,
              y: ballPos.y + ballVel.y * lead,
            },
            safeMinBounds
          );
          const bonus = e.f === this._lastRedChaser ? ROLE_SWITCH_HYSTERESIS : 0;
          const score = dist2D(e.f.pos, pt) - bonus;
          if (score < bestScore) {
            bestScore = score;
            primaryChaser = e;
            bestPt = pt;
          }
        }
        this._lastRedChaser = primaryChaser ? primaryChaser.f : null;
        if (primaryChaser) {
          plans.set(primaryChaser.f, {
            target: bestPt,
            role: 'InterceptLooseBall',
            deadzone: 8,
            evadeBlues: false,
          });
        }
      }

      const others = fieldReds.filter((e) => !primaryChaser || e.f !== primaryChaser.f);
      // Keep the same DefendCover player across ticks when possible to avoid role swapping
      let coverEntry = others.find((e) => e.f === this._lastRedCover) || others[0] || null;
      this._lastRedCover = coverEntry ? coverEntry.f : null;
      const reserved = [];
      let supportIdx = 0;
      for (let i = 0; i < others.length; i++) {
        const e = others[i];
        if (e === coverEntry) {
          // One defensive cover player between ball and Red goal (pushed closer into active midfield)
          const coverPos = clampToBounds(
            {
              x: Util.clamp(Util.lerp(ballPos.x, RIGHT_GOAL_X - 360, 0.42), -260, 780),
              y: Util.clamp(Util.lerp(GOAL_CENTER_Y, ballPos.y, 0.5), -560, -160),
            },
            safeMinBounds
          );
          reserved.push(coverPos);
          plans.set(e.f, {
            target: coverPos,
            role: 'DefendCover',
            deadzone: 20,
            evadeBlues: false,
          });
        } else {
          const laneY = RED_SUPPORT_LANES[supportIdx % RED_SUPPORT_LANES.length];
          supportIdx++;
          const anchor = {
            x: Util.clamp(ballPos.x - 180 - cfg.counterattackBoost * 160, -820, 680),
            y: laneY,
          };
          const spot = pickBestOpenSpot(
            anchor,
            ballPos,
            blues,
            reds,
            e.f,
            reserved,
            safeMinBounds,
            this._smoothTargets.get(e.f)
          );
          reserved.push(spot);
          plans.set(e.f, {
            target: spot,
            role: 'LooseSupport',
            deadzone: 20,
            evadeBlues: false,
          });
        }
      }
    }

    // Apply steering + movement + anti-bump separation + velocity sync for all active Red bots
    for (let i = 0; i < reds.length; i++) {
      const f = reds[i];
      if (f.isStunned()) continue;
      const plan = plans.get(f);
      if (!plan) {
        if (f.bot?.Steering) {
          f.bot.Steering._currentVelocity = { x: 0, y: 0, z: 0 };
        }
        roles[i] = { idx: i, role: 'Idle' };
        continue;
      }

      roles[i] = { idx: i, role: plan.role };
      const smoothTarget = this._smoothTargetFor(f, plan.target, plan.role);
      this._moveRedBot(
        f,
        smoothTarget,
        plan.deadzone,
        plan.evadeBlues,
        cfg,
        dt,
        reds,
        blues,
        redCarrier,
        safeMinBounds,
        hardBounds,
        ballPos
      );
    }

    this._enemyRoles = roles;
  }

  _decideRedCarrierAction(carrier, fieldReds, blues, cfg, safeMinBounds) {
    // 1. SHOOT CHECK
    const blueGoalCenter = { x: BLUE_GOAL_TARGET_X, y: GOAL_CENTER_Y };
    const distToGoal = dist2D(carrier.pos, blueGoalCenter);

    if (distToGoal <= cfg.shootRange) {
      let bestY = GOAL_CENTER_Y;
      let bestClearance = -Infinity;
      for (let i = 0; i < SHOT_TARGET_YS.length; i++) {
        const candY = SHOT_TARGET_YS[i];
        const clear = segmentClearance(
          carrier.pos,
          { x: BLUE_GOAL_SHOOT_X, y: candY },
          blues
        );
        if (clear > bestClearance) {
          bestClearance = clear;
          bestY = candY;
        }
      }

      const distToGoalLine = carrier.pos.x - LEFT_GOAL_X;
      if (bestClearance > 56 || distToGoalLine < 400) {
        const jitter = Util.randRange(-cfg.shotAccuracyJitter, cfg.shotAccuracyJitter);
        const shootY = Util.clamp(bestY + jitter, -530, -155);
        const shootTarget = { x: BLUE_GOAL_SHOOT_X, y: shootY };
        const diff = Util.vecSub(shootTarget, carrier.pos);
        const d = Util.vecLen(diff);
        if (d > 1) {
          const dir = { x: diff.x / d, y: diff.y / d };
          const charge = Util.clamp(d * 1.15, 280, 1450);
          carrier.throw_ball(dir, charge);
          this._stats.enemyShots += 1;
          this._carrierPassTimer = cfg.passCooldown;
          return {
            target: { x: carrier.pos.x, y: carrier.pos.y },
            role: 'ShootGoal',
            deadzone: 20,
            evadeBlues: false,
          };
        }
      }
    }

    // 2. PASS CHECK
    if (this._carrierPassTimer <= 0) {
      const pressureDist = nearestOpponentDist(carrier.pos, blues);
      const bestMate = this._selectBestRedPassTarget(carrier, fieldReds, blues, false);
      if (
        bestMate &&
        bestMate.laneClear > 66 &&
        (pressureDist < cfg.pressurePassDist || bestMate.forwardGain > 160)
      ) {
        this._throwRedLeadPass(carrier, bestMate.f, cfg);
        this._stats.enemyPasses += 1;
        this._carrierPassTimer = cfg.passCooldown;
        return {
          target: { x: carrier.pos.x, y: carrier.pos.y },
          role: 'PassBall',
          deadzone: 20,
          evadeBlues: false,
        };
      }
    }

    // 3. DRIBBLE + EVADE toward Blue goal
    let bestLaneY = GOAL_CENTER_Y;
    let bestLaneClear = -Infinity;
    const driveYs = [-210, -360, -510];
    for (let i = 0; i < driveYs.length; i++) {
      const pt = { x: Math.max(-1140, carrier.pos.x - 320), y: driveYs[i] };
      const clear = segmentClearance(carrier.pos, pt, blues);
      if (clear > bestLaneClear) {
        bestLaneClear = clear;
        bestLaneY = driveYs[i];
      }
    }

    const driveTarget = clampToBounds(
      {
        x: -1140,
        y: Util.lerp(carrier.pos.y, bestLaneY, 0.55),
      },
      safeMinBounds
    );

    return {
      target: driveTarget,
      role: 'DribbleAttack',
      deadzone: 12,
      evadeBlues: true,
    };
  }

  _selectBestRedPassTarget(carrier, fieldReds, blues, allowAnyForward) {
    let best = null;
    let bestScore = -Infinity;

    for (let i = 0; i < fieldReds.length; i++) {
      const entry = fieldReds[i];
      const mate = entry.f;
      if (!mate || mate === carrier || mate.isStunned()) continue;

      const d = dist2D(carrier.pos, mate.pos);
      if (d < 130 || d > 1150) continue;

      const openness = Math.min(nearestOpponentDist(mate.pos, blues), 340);
      const forwardGain = carrier.pos.x - mate.pos.x; // positive = closer to Blue goal
      const laneClear = segmentClearance(carrier.pos, mate.pos, blues);

      if (!allowAnyForward && forwardGain < -260) continue;
      if (openness < 80) continue;

      const score =
        openness * 1.15 +
        forwardGain * 0.95 +
        Math.min(laneClear, 220) * 1.0 -
        d * 0.12;

      if (score > bestScore) {
        bestScore = score;
        best = { f: mate, openness, forwardGain, laneClear, dist: d };
      }
    }
    return best;
  }

  _throwRedLeadPass(carrier, mate, cfg) {
    const rawDist = dist2D(carrier.pos, mate.pos);
    const estCharge = Util.clamp(rawDist * 1.05, 220, 1250);
    const estBallSpeed = Util.clamp((estCharge / 2000.0) * 10 + 6, 6, 18);
    const leadFrames = Util.clamp(rawDist / estBallSpeed, 0, 42);

    const mateVel = mate.get_calculated_velocity();
    const lc = this.main.levelController;
    const safeB = getSafeMinBounds(lc, 20);
    const leadPos = clampToBounds(
      {
        x: mate.pos.x + mateVel.x * leadFrames * cfg.leadPassFactor,
        y: mate.pos.y + mateVel.y * leadFrames * cfg.leadPassFactor,
      },
      safeB
    );

    const diff = Util.vecSub(leadPos, carrier.pos);
    const d = Util.vecLen(diff);
    if (d > 1) {
      const dir = { x: diff.x / d, y: diff.y / d };
      const charge = Util.clamp(d * 1.08, 220, 1300);
      carrier.throw_ball(dir, charge);
    }
  }

  _moveRedBot(
    f,
    target,
    deadzone,
    evadeBlues,
    cfg,
    dt,
    reds,
    blues,
    redCarrier,
    safeMinBounds,
    hardBounds,
    ballPos
  ) {
    const steering = f.bot?.Steering;
    const curVel = steering
      ? { x: steering._currentVelocity.x || 0, y: steering._currentVelocity.y || 0 }
      : { x: 0, y: 0 };

    const dx = target.x - f.pos.x;
    const dy = target.y - f.pos.y;
    const dist = Math.hypot(dx, dy);

    const sep = computeTeammateSeparation(f, reds, redCarrier, target, safeMinBounds, 118, 148);
    const sepMag = Math.hypot(sep.x, sep.y);
    const hasSep = sepMag > 0.1;
    const hasStrongSep = sepMag > 0.35;

    // Hysteresis settle state prevents boundary chatter around target
    if (f._aiSettled) {
      if (dist > deadzone + SETTLE_HYSTERESIS || hasStrongSep || evadeBlues) {
        f._aiSettled = false;
      }
    } else if (dist <= deadzone && !hasStrongSep && !evadeBlues) {
      f._aiSettled = true;
    }

    let desiredX = 0;
    let desiredY = 0;

    if (!f._aiSettled && dist > deadzone * 0.5) {
      const slowRadius = Math.max(110, deadzone * 4.0);
      const ramp = Util.clamp(
        (dist - deadzone * 0.5) / Math.max(1, slowRadius - deadzone * 0.5),
        0,
        1
      );
      const spd = cfg.maxSpeed * ramp;
      desiredX = (dx / dist) * spd;
      desiredY = (dy / dist) * spd;
    }

    // Dribble lateral evasion away from nearby Blue defenders
    if (evadeBlues && cfg.dribbleEvadeWeight > 0) {
      let evX = 0;
      let evY = 0;
      for (let i = 0; i < blues.length; i++) {
        const b = blues[i];
        if (!b || b.isStunned()) continue;
        const bx = f.pos.x - b.pos.x;
        const by = f.pos.y - b.pos.y;
        const bd = Math.hypot(bx, by);
        if (bd < 250 && bd > 0.01) {
          const w = ((250 - bd) / 250) * cfg.dribbleEvadeWeight;
          evX += (bx / bd) * w * 70;
          evY += (by / bd) * w * 195;
          if (Math.abs(by) < 55 && b.pos.x < f.pos.x) {
            const breakDir = f.pos.y > GOAL_CENTER_Y ? -1 : 1;
            evY += breakDir * w * 150;
          }
        }
      }
      desiredX += evX;
      desiredY += evY;
    }

    // Teammate separation (anti-bump)
    if (hasSep) {
      const sepGain = f._aiSettled ? 70 : 125;
      desiredX += sep.x * sepGain;
      desiredY += sep.y * sepGain;
    }

    // Soft inward steering near minGameBounds
    if (f.pos.x < safeMinBounds.minX) desiredX += (safeMinBounds.minX - f.pos.x) * 2.5;
    if (f.pos.x > safeMinBounds.maxX) desiredX -= (f.pos.x - safeMinBounds.maxX) * 2.5;
    if (f.pos.y < safeMinBounds.minY) desiredY += (safeMinBounds.minY - f.pos.y) * 2.5;
    if (f.pos.y > safeMinBounds.maxY) desiredY -= (f.pos.y - safeMinBounds.maxY) * 2.5;

    const desMag = Math.hypot(desiredX, desiredY);
    if (desMag > cfg.maxSpeed) {
      desiredX = (desiredX / desMag) * cfg.maxSpeed;
      desiredY = (desiredY / desMag) * cfg.maxSpeed;
    }

    if (f._aiSettled && !hasStrongSep && !evadeBlues) {
      curVel.x *= 0.72;
      curVel.y *= 0.72;
      if (Math.hypot(curVel.x, curVel.y) < 5) {
        curVel.x = 0;
        curVel.y = 0;
      }
      if (ballPos && Math.abs(ballPos.x - f.pos.x) > FACING_BALL_DEADBAND) {
        f.set_facing_smooth(ballPos.x >= f.pos.x ? 1 : -1);
      }
    } else {
      const gain = dist < 90 ? 4.2 : 5.5;
      let fx = (desiredX - curVel.x) * gain;
      let fy = (desiredY - curVel.y) * gain;
      const fMag = Math.hypot(fx, fy);
      if (fMag > cfg.maxForce) {
        fx = (fx / fMag) * cfg.maxForce;
        fy = (fy / fMag) * cfg.maxForce;
      }
      curVel.x += fx * dt;
      curVel.y += fy * dt;
      const vMag = Math.hypot(curVel.x, curVel.y);
      if (vMag > cfg.maxSpeed) {
        curVel.x = (curVel.x / vMag) * cfg.maxSpeed;
        curVel.y = (curVel.y / vMag) * cfg.maxSpeed;
      }
    }

    const guardedStep = guardAgainstTeammateBump(
      f,
      curVel.x * dt,
      curVel.y * dt,
      reds,
      redCarrier
    );

    const maxStep = Math.max(4.5, cfg.maxSpeed * dt * 1.2);
    const nextPos = stepWithinBounds(
      f.pos,
      guardedStep.x,
      guardedStep.y,
      hardBounds,
      maxStep
    );
    const movedX = nextPos.x - f.pos.x;
    const movedY = nextPos.y - f.pos.y;
    f.pos.x = nextPos.x;
    f.pos.y = nextPos.y;

    const finalVx = dt > 0 ? movedX / dt : 0;
    const finalVy = dt > 0 ? movedY / dt : 0;

    if (steering) {
      steering._maxSpeed = cfg.maxSpeed;
      steering._maxForce = cfg.maxForce;
      steering._currentVelocity = { x: finalVx, y: finalVy, z: 0 };
    }
  }
}

export default ImprovedAIController;
