/**
 * Port of Assets/Scripts/Ai/BotBase.cs
 * Responsible for controlling the AI of a single bot.
 */

import { PauseFlags, Team, FieldPosition, FIXED_DT } from '../Constants.js';
import { Util } from '../Util.js';
import { FiniteStateMachine } from './FSM.js';
import { Steering } from './Steering.js';
import {
  BotConstants,
  BotState_Idle,
  BotState_GoHome,
  BotState_ReceivePass,
  BotState_Wait,
  BotState_Dribble,
} from './BotStates.js';

export { FieldPosition };

export class BotBase {
  constructor(main, footballer) {
    this.main = main;
    this.footballer = footballer;
    if (footballer && !footballer.bot) {
      footballer.bot = this;
    }

    this._FSM = new FiniteStateMachine();
    this._steering = new Steering(footballer);

    this.TeamBase = null;
    this.FieldPosition = FieldPosition.Defender;
    this.HomePosition = { x: 0, y: 0, z: 0 };
    this.DribbleTime = 0.0;
    this.RoamTime = 0.0;

    this._FSM.Configure(this, BotState_Idle.Instance);
  }

  get DBG_FSM() {
    return this._FSM;
  }

  get Steering() {
    return this._steering;
  }

  get Team() {
    return this.TeamBase ? this.TeamBase.Team : Team.None;
  }

  get OtherTeam() {
    return this.Team === Team.PlayerTeam ? Team.EnemyTeam : Team.PlayerTeam;
  }

  get pos() {
    return this.footballer.pos;
  }

  get levelController() {
    return this.main.levelController;
  }

  get fieldController() {
    return this.main.fieldController;
  }

  ChangeState(state) {
    this._FSM.ChangeState(state);
  }

  RevertState() {
    const prev = this._FSM.PreviousState;
    if (!prev || prev === BotState_Wait.Instance) {
      this._FSM.ChangeState(BotState_GoHome.Instance);
    } else {
      this._FSM.ChangeState(prev);
    }
  }

  Msg_GoHome() {
    this.ChangeState(BotState_GoHome.Instance);
  }

  IsAtHomePosition() {
    return Util.vecDist(this.HomePosition, this.footballer.pos) <= BotConstants.ArriveDistance;
  }

  GetDistanceFromGoal(team) {
    return Util.vecDist(this.GetGoalpostPosition(team), this.footballer.pos);
  }

  GetGoalpostPosition(team) {
    const { top, bottom } = this.GetGoalpostPositions(team);
    return Util.vecScale(Util.vecAdd(top, bottom), 0.5);
  }

  GetGoalpostPositions(team) {
    const fc = this.main.fieldController;
    let res;
    if (team === Team.PlayerTeam) {
      res = fc.getLeftGoalLinePositions ? fc.getLeftGoalLinePositions() : fc.GetLeftGoalLinePositions();
    } else {
      res = fc.getRightGoalLinePositions ? fc.getRightGoalLinePositions() : fc.GetRightGoalLinePositions();
    }
    if (Array.isArray(res)) {
      return { top: res[0], bottom: res[1] };
    }
    return res;
  }

  GetBallDistance() {
    return Util.vecDist(this.GetBallPosition(), this.footballer.pos);
  }

  GetBallPosition() {
    const pos = this.main.levelController.currentBallPosition();
    return { x: pos.x || 0, y: pos.y || 0, z: pos.z || 0 };
  }

  GetBallVelocity() {
    const vel = this.main.levelController.currentLooseBallVelocity();
    return { x: vel.x || 0, y: vel.y || 0, z: vel.z || 0 };
  }

  ThrowBall(targetPos) {
    const throwDir = Util.vecSub(targetPos, this.footballer.pos);
    const throwDist = Util.vecLen(throwDir);
    if (throwDist > 0.001) {
      const normDir = Util.vecScale(throwDir, 1.0 / throwDist);
      this.footballer.throw_ball(normDir, throwDist);
    } else {
      const fallbackDir = this.Team === Team.EnemyTeam ? { x: -1, y: 0, z: 0 } : { x: 1, y: 0, z: 0 };
      this.footballer.throw_ball(fallbackDir, 100.0);
    }
  }

  IsBallLoose() {
    return this.GetBallOwner() === null;
  }

  GetBallTeamOwner() {
    const owner = this.GetBallOwner();
    if (owner !== null) {
      return owner.Team;
    }
    return Team.None;
  }

  GetBallOwner() {
    const footballer = this.main.levelController.nullableCurrentFootballerWithBall();
    if (footballer != null) {
      return footballer.bot || footballer.botBase || null;
    }
    return null;
  }

  GetClosestTeammate() {
    const members = this.TeamBase.GetTeamExcept(this);
    let minDist = Infinity;
    let minIdx = -1;
    for (let i = 0; i < members.length; i++) {
      const dist = Util.vecDist(this.footballer.pos, members[i].footballer.pos);
      if (dist < minDist) {
        minDist = dist;
        minIdx = i;
      }
    }
    if (minIdx === -1) {
      return null;
    }
    return members[minIdx];
  }

  Msg_ReceivePass() {
    // Stay in position.
    if (this.FieldPosition === FieldPosition.Keeper) {
      return;
    }

    this.ChangeState(BotState_ReceivePass.Instance);
  }

  Msg_Stunned() {
    if (this._FSM.CurrentState !== BotState_Wait.Instance) {
      this.ChangeState(BotState_Wait.Instance);
    }
  }

  Msg_GotBall() {
    if (
      this.FieldPosition === FieldPosition.Defender ||
      this.FieldPosition === FieldPosition.Attacker
    ) {
      this.ChangeState(BotState_Dribble.Instance);
    }
  }

  Msg_LostBall() {}

  IsStunned() {
    if (typeof this.footballer.isStunned === 'function') {
      return this.footballer.isStunned();
    }
    return this.footballer._current_mode === 'Stunned' || this.footballer._current_mode === 3;
  }

  FixedUpdate(dt = FIXED_DT) {
    if (this.main.isPaused(PauseFlags.TimeOut | PauseFlags.Ai)) {
      return;
    }
    // HACK: don't update for player
    if (this.Team === Team.PlayerTeam) {
      return;
    }

    this._FSM.Update(dt);
    this._steering.DoUpdate(dt);
  }
}
