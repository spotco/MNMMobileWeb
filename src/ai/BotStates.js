/**
 * Port of Assets/Scripts/Ai/BotStates.cs
 */

import { FieldPosition, FieldRegion, FIXED_DT } from '../Constants.js';
import { Util } from '../Util.js';
import { FSMState } from './FSM.js';

export const BotConstants = Object.freeze({
  ArriveDistance: 10.0,
  KeeperFetchDistance: 400.0,
  DefenderChaseDistance: 500.0,
  AttackerShootDistance: 400.0,
});

function getFieldSize(bot) {
  const fc = bot.main.fieldController;
  return fc.getFieldSize ? fc.getFieldSize() : fc.GetFieldSize();
}

function getRegionPosition(bot, idx) {
  const fc = bot.main.fieldController;
  return fc.getRegionPosition ? fc.getRegionPosition(idx) : fc.GetRegionPosition(idx);
}

export class BotState_TendGoal extends FSMState {
  Enter(bot) {
    bot.Steering.ArriveOn();
  }

  Execute(bot) {
    {
      const { top, bottom } = bot.GetGoalpostPositions(bot.Team);
      const closest = Util.closestPtPointSegment(top, bottom, bot.GetBallPosition());
      const targetPos = closest && closest.point ? closest.point : closest;
      bot.Steering.CurrentTarget = targetPos;
    }

    const ballOwner = bot.GetBallOwner();

    // We have the ball - throw it back into play.
    if (ballOwner === bot) {
      bot.ChangeState(BotState_PutBallBackInPlay.Instance);
      return;
    }

    // Ball is loose and close to us - go get it.
    const ballDistance = Util.vecDist(bot.GetBallPosition(), bot.footballer.pos);
    if (ballOwner === null && ballDistance <= BotConstants.KeeperFetchDistance) {
      bot.ChangeState(BotState_Intercept.Instance);
      return;
    }
  }

  Exit(bot) {
    bot.Steering.ArriveOff();
  }
}
BotState_TendGoal.Instance = new BotState_TendGoal();

export class BotState_Intercept extends FSMState {
  Enter(bot) {
    bot.Steering.PursuitOn();
  }

  Execute(bot) {
    if (!bot.IsBallLoose()) {
      bot.ChangeState(BotState_GoHome.Instance);
      return;
    }

    if (bot.GetDistanceFromGoal(bot.Team) >= BotConstants.KeeperFetchDistance) {
      bot.ChangeState(BotState_GoHome.Instance);
      return;
    }

    bot.Steering.CurrentTarget = bot.GetBallPosition();
    bot.Steering.CurrentEvaderVelocity = bot.GetBallVelocity();
  }

  Exit(bot) {
    bot.Steering.PursuitOff();
  }
}
BotState_Intercept.Instance = new BotState_Intercept();

export class BotState_PutBallBackInPlay extends FSMState {
  Enter(_bot) {}

  Execute(bot) {
    // Throw the ball.
    if (bot.GetBallOwner() === bot) {
      const throwTarget = bot.GetClosestTeammate();
      if (throwTarget) {
        bot.ThrowBall(throwTarget.footballer.pos);
      }
    }

    bot.ChangeState(BotState_GoHome.Instance);
  }

  Exit(_bot) {}
}
BotState_PutBallBackInPlay.Instance = new BotState_PutBallBackInPlay();

export class BotState_GoHome extends FSMState {
  Enter(bot) {
    bot.Steering.ArriveOn();
    bot.Steering.CurrentTarget = bot.HomePosition;
  }

  Execute(bot) {
    if (Util.vecDist(bot.HomePosition, bot.footballer.pos) <= BotConstants.ArriveDistance) {
      if (bot.FieldPosition === FieldPosition.Keeper) {
        bot.ChangeState(BotState_TendGoal.Instance);
      } else {
        bot.ChangeState(BotState_Idle.Instance);
      }
    }
  }

  Exit(bot) {
    bot.Steering.ArriveOff();
  }
}
BotState_GoHome.Instance = new BotState_GoHome();

export class BotState_Idle extends FSMState {
  Enter(_bot) {}

  Execute(bot) {
    if (bot.FieldPosition === FieldPosition.Defender) {
      if (bot.GetBallTeamOwner() === bot.Team) {
        // If a teammate already has it, do nothing.
      } else {
        if (Util.vecDist(bot.HomePosition, bot.GetBallPosition()) <= BotConstants.DefenderChaseDistance) {
          bot.ChangeState(BotState_ChaseBall.Instance);
          return;
        }
      }
    } else if (bot.FieldPosition === FieldPosition.Attacker) {
      // Teammate forward has the ball, let's help him.
      const owner = bot.GetBallOwner();
      if (
        owner !== null &&
        owner.Team === bot.Team &&
        owner !== bot &&
        owner.FieldPosition === FieldPosition.Attacker
      ) {
        bot.ChangeState(BotState_Pressure.Instance);
        return;
      }

      const ballPosition = bot.GetBallPosition();
      const fieldRegion = bot.TeamBase.GetFieldRegion(ballPosition);

      // Get ball.
      if (fieldRegion === FieldRegion.Midfield) {
        // Attempt to stay in bot's vertical half of the field (top/bottom).
        const verticalOffset = Math.abs(bot.HomePosition.y - ballPosition.y);
        const checkHeight = getFieldSize(bot).y * 0.333333;
        if (verticalOffset < checkHeight) {
          bot.ChangeState(BotState_ChaseBall.Instance);
          return;
        }
      }
      // Ball is loose in forward region - get it.
      if (fieldRegion === FieldRegion.Forwardfield) {
        if (bot.GetBallOwner() === null) {
          bot.ChangeState(BotState_ChaseBall.Instance);
          return;
        }
      }
    }

    if (bot.FieldPosition !== FieldPosition.Keeper) {
      bot.ChangeState(BotState_Roam.Instance);
    }
  }

  Exit(_bot) {}
}
BotState_Idle.Instance = new BotState_Idle();

export class BotState_Roam extends FSMState {
  _getRoamPosition(bot) {
    const rawDir = Util.randomOnUnitCircle();
    const dir = { x: rawDir.x, y: rawDir.y, z: rawDir.z || 0 };
    const offset = Util.randRange(40.0, 60.0);
    return Util.vecAdd(bot.HomePosition, Util.vecScale(dir, offset));
  }

  Enter(bot) {
    bot.Steering.ArriveOn();
    bot.Steering.CurrentTarget = this._getRoamPosition(bot);
    bot.RoamTime = Util.randRange(0.5, 1.0);
  }

  Execute(bot, dt = FIXED_DT) {
    if (Util.vecDist(bot.Steering.CurrentTarget, bot.footballer.pos) <= BotConstants.ArriveDistance) {
      bot.Steering.ArriveOff();

      if (bot.RoamTime <= 0.0) {
        bot.ChangeState(BotState_Idle.Instance);
      } else {
        bot.RoamTime -= dt;
      }
    }
  }

  Exit(bot) {
    bot.Steering.ArriveOff();
  }
}
BotState_Roam.Instance = new BotState_Roam();

export class BotState_Wait extends FSMState {
  Enter(bot) {
    bot.Steering.AllOff();
  }

  Execute(bot) {
    if (bot.IsStunned()) {
      // Waiting..
      return;
    }

    // Unstunned. Guard against reverting back into Wait if bumped twice quickly.
    const prev = bot.DBG_FSM.PreviousState;
    if (!prev || prev === BotState_Wait.Instance) {
      bot.ChangeState(BotState_GoHome.Instance);
    } else {
      bot.RevertState();
    }
  }

  Exit(_bot) {}
}
BotState_Wait.Instance = new BotState_Wait();

export class BotState_Pressure extends FSMState {
  Enter(bot) {
    // Somewhere in offensive territory...
    const r0 = getRegionPosition(bot, 0);
    const r8 = getRegionPosition(bot, 8);
    const pressurePos = Util.vecScale(Util.vecAdd(r0, r8), 0.5);
    bot.Steering.ArriveOn();
    bot.Steering.CurrentTarget = pressurePos;
  }

  Execute(bot) {
    if (bot.FieldPosition !== FieldPosition.Attacker) {
      return;
    }

    // Other team has the ball.
    if (bot.GetBallTeamOwner() === bot.OtherTeam) {
      bot.ChangeState(BotState_ChaseBall.Instance);
      return;
    }

    // Arrived.
    if (Util.vecDist(bot.Steering.CurrentTarget, bot.footballer.pos) <= BotConstants.ArriveDistance) {
      bot.ChangeState(BotState_Idle.Instance);
      return;
    }

    // If we overshoot ball position, stop.
    if (bot.footballer.pos.x < bot.GetBallPosition().x) {
      bot.ChangeState(BotState_Idle.Instance);
      return;
    }
  }

  Exit(bot) {
    bot.Steering.ArriveOff();
  }
}
BotState_Pressure.Instance = new BotState_Pressure();

export class BotState_ChaseBall extends FSMState {
  Enter(bot) {
    bot.Steering.PursuitOn();
  }

  Execute(bot) {
    if (bot.FieldPosition === FieldPosition.Defender) {
      // Too far - go home.
      if (Util.vecDist(bot.HomePosition, bot.GetBallPosition()) > BotConstants.DefenderChaseDistance) {
        bot.ChangeState(BotState_GoHome.Instance);
        return;
      }

      // We got the ball!
      if (bot.GetBallOwner() === bot) {
        bot.ChangeState(BotState_Dribble.Instance);
        return;
      }

      // Someone else from our team got it - go home.
      if (bot.GetBallTeamOwner() === bot.Team) {
        bot.ChangeState(BotState_GoHome.Instance);
        return;
      }
    } else if (bot.FieldPosition === FieldPosition.Attacker) {
      // We got the ball!
      const ballOwner = bot.GetBallOwner();
      if (ballOwner === bot) {
        bot.ChangeState(BotState_Dribble.Instance);
        return;
      }

      const ballPosition = bot.GetBallPosition();
      const fieldRegion = bot.TeamBase.GetFieldRegion(ballPosition);
      // Ignore - defender will get it.
      if (fieldRegion === FieldRegion.Backfield) {
        bot.ChangeState(BotState_Idle.Instance);
        return;
      }

      // Ball in forward region and other team has control.
      if (fieldRegion === FieldRegion.Forwardfield) {
        if (ballOwner !== null && ballOwner.Team !== bot.Team) {
          bot.ChangeState(BotState_GoHome.Instance);
          return;
        }
      }

      // Someone else from our team has the ball.
      if (bot.GetBallTeamOwner() === bot.Team) {
        bot.ChangeState(BotState_Pressure.Instance);
        return;
      }
    }

    bot.Steering.CurrentTarget = bot.GetBallPosition();
    bot.Steering.CurrentEvaderVelocity = bot.GetBallVelocity();
  }

  Exit(bot) {
    bot.Steering.PursuitOff();
  }
}
BotState_ChaseBall.Instance = new BotState_ChaseBall();

export class BotState_Dribble extends FSMState {
  Enter(bot) {
    if (bot.FieldPosition === FieldPosition.Defender) {
      bot.DribbleTime = Util.randRange(0.5, 1.0);
    } else if (bot.FieldPosition === FieldPosition.Attacker) {
      bot.DribbleTime = Util.randRange(4.0, 6.0);
    }

    bot.Steering.SeekOn();
    bot.Steering.CurrentTarget = bot.GetGoalpostPosition(bot.OtherTeam);
  }

  Execute(bot, dt = FIXED_DT) {
    if (bot.FieldPosition === FieldPosition.Defender) {
      // Lost the ball.
      if (bot.GetBallOwner() !== bot) {
        bot.ChangeState(BotState_ChaseBall.Instance);
        return;
      }

      bot.DribbleTime -= dt;
      if (bot.DribbleTime <= 0.0) {
        const throwTarget = bot.GetClosestTeammate();
        if (throwTarget) {
          bot.ThrowBall(throwTarget.footballer.pos);
          bot.ChangeState(BotState_GoHome.Instance);
          throwTarget.Msg_ReceivePass();
        } else {
          bot.ChangeState(BotState_GoHome.Instance);
        }
      }
    } else if (bot.FieldPosition === FieldPosition.Attacker) {
      // Lost the ball.
      if (bot.GetBallOwner() !== bot) {
        bot.ChangeState(BotState_ChaseBall.Instance);
        return;
      }

      const goalPos = bot.GetGoalpostPosition(bot.OtherTeam);
      const distToGoal = Util.vecDist(bot.footballer.pos, goalPos);
      bot.DribbleTime -= dt;
      if (distToGoal < BotConstants.AttackerShootDistance || bot.DribbleTime <= 0.0) {
        bot.ThrowBall(goalPos);
        bot.ChangeState(BotState_Pressure.Instance);
        return;
      }
    }
  }

  Exit(bot) {
    bot.Steering.SeekOff();
  }
}
BotState_Dribble.Instance = new BotState_Dribble();

export class BotState_ReceivePass extends FSMState {
  Enter(bot) {
    bot.Steering.PursuitOn();
  }

  Execute(bot) {
    if (bot.FieldPosition === FieldPosition.Defender) {
      if (bot.GetBallOwner() === bot) {
        bot.ChangeState(BotState_Dribble.Instance);
        return;
      }

      if (!bot.IsBallLoose()) {
        bot.ChangeState(BotState_GoHome.Instance);
        return;
      }
    } else if (bot.FieldPosition === FieldPosition.Attacker) {
      if (bot.GetBallOwner() === bot) {
        bot.ChangeState(BotState_Dribble.Instance);
        return;
      }

      if (!bot.IsBallLoose()) {
        bot.ChangeState(BotState_ChaseBall.Instance);
        return;
      }
    }

    bot.Steering.CurrentTarget = bot.GetBallPosition();
    bot.Steering.CurrentEvaderVelocity = bot.GetBallVelocity();
  }

  Exit(bot) {
    bot.Steering.PursuitOff();
  }
}
BotState_ReceivePass.Instance = new BotState_ReceivePass();
