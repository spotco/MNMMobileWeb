/**
 * Port of Assets/Scripts/Ai/TeamStates.cs
 */

import { PauseFlags } from '../Constants.js';
import { FSMState } from './FSM.js';

export class TeamState_Attack extends FSMState {
  Enter(_team) {}

  Execute(team) {
    if (team.GetBallTeamOwner() === team.OtherTeam) {
      team.ChangeState(TeamState_Defend.Instance);
    }
  }

  Exit(_team) {}
}
TeamState_Attack.Instance = new TeamState_Attack();

export class TeamState_Defend extends FSMState {
  Enter(_team) {}

  Execute(team) {
    if (team.GetBallTeamOwner() === team.Team) {
      team.ChangeState(TeamState_Attack.Instance);
    }
  }

  Exit(_team) {}
}
TeamState_Defend.Instance = new TeamState_Defend();

export class TeamState_Wait extends FSMState {
  Enter(team) {
    team.main.pause(PauseFlags.Ai);
  }

  Execute(_team) {}

  Exit(team) {
    team.main.unpause(PauseFlags.Ai);
  }
}
TeamState_Wait.Instance = new TeamState_Wait();
