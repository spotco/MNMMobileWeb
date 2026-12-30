/**
 * Port of Assets/Scripts/Ai/TeamBase.cs
 * Responsible for controlling members of a team, and dictating overall
 * team strategy (defense, offense, etc).
 */

import { PauseFlags, Team, FieldRegion, FIXED_DT } from '../Constants.js';
import { FiniteStateMachine } from './FSM.js';
import { TeamState_Wait, TeamState_Defend } from './TeamStates.js';

export { FieldRegion };

export class TeamBase {
  constructor(main, team = Team.None) {
    this.main = main;
    this.Team = team;
    this._teamMembers = [];

    this._FSM = new FiniteStateMachine();
    this._FSM.Configure(this, TeamState_Wait.Instance);
  }

  get DBG_FSM() {
    return this._FSM;
  }

  get OtherTeam() {
    return this.Team === Team.PlayerTeam ? Team.EnemyTeam : Team.PlayerTeam;
  }

  get TeamMembers() {
    return this._teamMembers;
  }

  GetTeamExcept(exceptBot) {
    const members = [];
    for (let i = 0; i < this._teamMembers.length; i++) {
      if (exceptBot !== this._teamMembers[i]) {
        members.push(this._teamMembers[i]);
      }
    }
    return members;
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

  SetPlayers(bots) {
    for (let i = 0; i < bots.length; i++) {
      bots[i].TeamBase = this;
    }

    this._teamMembers = bots.slice();
  }

  StartMatch() {
    this.ChangeState(TeamState_Defend.Instance);

    for (let i = 0; i < this._teamMembers.length; i++) {
      this._teamMembers[i].Msg_GoHome();
    }
  }

  /*
    Field regions:
    0  3  6  9 12 15
    1  4  7 10 13 16
    2  5  8 11 14 17
  */
  GetFieldRegion(pos) {
    const fc = this.main.fieldController;
    const region = fc.getRegion ? fc.getRegion(pos) : fc.GetRegion(pos);
    if (this.Team === Team.EnemyTeam) {
      // Assuming enemy team is on right side
      if (region < 6) {
        return FieldRegion.Forwardfield;
      } else if (region < 12) {
        return FieldRegion.Midfield;
      } else {
        return FieldRegion.Backfield;
      }
    } else {
      return FieldRegion.None;
    }
  }

  ChangeState(state) {
    this._FSM.ChangeState(state);
  }

  FixedUpdate(dt = FIXED_DT) {
    if (this.main.isPaused(PauseFlags.TimeOut | PauseFlags.Ai)) {
      return;
    }

    this._FSM.Update(dt);
  }
}
