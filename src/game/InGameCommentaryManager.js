/**
 * Port of Assets/Scripts/InGameCommentaryManager.cs
 * Manages the interactive Q1 tutorial and dynamic play-by-play skeleton commentary.
 */

import { CommentaryEvent, Team } from '../Constants.js';
import { Util } from '../Util.js';

export { CommentaryEvent };

const IDLE_COMMENTARIES = [
  { _text: 'They need a good play here.', _announcer: 1 },
  { _text: "If they don't put up points I don't see how they can win.", _announcer: 2 },
  { _text: 'Are they going to run or pass?', _announcer: 1 },
  { _text: "They'll score if they can get it in the goal.", _announcer: 2 },
  { _text: 'Some yards is better than none yards.', _announcer: 2 },
  { _text: 'Real doozy of a game here...', _announcer: 2 },
  { _text: "This game's making me BONE TIRED...", _announcer: 2 },
  { _text: 'When are they gonna make their move?', _announcer: 1 },
];

const PASS_COMPLETE_COMMENTARIES = [
  { _text: 'Nice pass completion by the Blues!', _announcer: 1 },
  { _text: 'The Blues are moving the BONE forward.', _announcer: 2 },
  { _text: 'He SPINE-D that one from across the field!', _announcer: 2 },
  { _text: 'What a perfect spiral, right down the field.', _announcer: 1 },
  { _text: "They're really racking up the yards on this drive.", _announcer: 1 },
  { _text: 'I think they call that play Spider 2 Y Bananna.', _announcer: 2 },
  { _text: "The forward's making a go at it!", _announcer: 1 },
  { _text: "That's some good play calling there.", _announcer: 1 },
  { _text: 'Quick, short passes down the field. I like it!', _announcer: 1 },
  { _text: "He's 10 of 12 on the day.", _announcer: 1 },
  { _text: "They're taking the long bomb!", _announcer: 2 },
];

const FUMBLED_COMMENTARIES = [
  { _text: 'And they jarred the ball loose!', _announcer: 1 },
  { _text: 'BONE breaking hit right there!', _announcer: 2 },
  { _text: "And he can't hold on to the ball!", _announcer: 1 },
  { _text: 'Fumble!', _announcer: 1 },
  { _text: "That guy's got a real BONE to pick!", _announcer: 2 },
  { _text: 'Loose ball!', _announcer: 1 },
];

const INTERCEPTION_COMMENTARIES = [
  { _text: 'That pick really hit my FUNNYBONE here!', _announcer: 2 },
  { _text: 'Intercepted! What a terrible mistake!', _announcer: 1 },
  { _text: 'This team just got picked CLEAN!', _announcer: 2 },
  { _text: "They're lacking a little coordination here...", _announcer: 1 },
  { _text: 'What a BONEHEADED turnover!', _announcer: 1 },
  { _text: 'Oh no! Who was he even aiming to?', _announcer: 1 },
  { _text: "I'm glad I've got no nose, cuz that shot STANK!", _announcer: 2 },
  { _text: 'At least they GRAVE it their all!', _announcer: 2 },
];

const BLOCK_COMMENTARIES = [
  { _text: 'Solid blocking there!', _announcer: 1 },
  { _text: 'Ouch! Hard block in the back.', _announcer: 1 },
  { _text: "Lucky they didn't call holding on that one.", _announcer: 1 },
  { _text: 'Nice block! I could feel that one in my bones.', _announcer: 2 },
  { _text: 'He got a little RATTLED up there.', _announcer: 2 },
  { _text: "They don't call this a contact sport for no reason!", _announcer: 1 },
  { _text: "It's monsters blocking monsters out there!", _announcer: 1 },
  { _text: 'What a MONSTER block they just made out there!', _announcer: 2 },
  { _text: 'That hit went a little low.', _announcer: 1 },
  { _text: 'Should have called a penalty on that one.', _announcer: 1 },
  { _text: "Now that's some good tackling form.", _announcer: 1 },
  { _text: 'No wonder they call them the Legion of Boom!', _announcer: 2 },
];

const OUT_OF_BOUNDS_COMMENTARIES = [
  { _text: 'And the ball gets knocked out of bounds!', _announcer: 1 },
  { _text: "And that one's gonna be taken out!", _announcer: 1 },
  { _text: 'Out of bounds! Time for the onside kick?', _announcer: 1 },
  { _text: 'Now this is what I call refball!', _announcer: 2 },
  { _text: 'Anyone remember deflategate?', _announcer: 2 },
  { _text: 'And he gives this one to the refs!', _announcer: 1 },
];

const SHOT_ON_GOAL_COMMENTARIES = [
  { _text: 'And he takes a shot on goal!', _announcer: 1 },
  { _text: 'He cuts inside, and shoots!', _announcer: 1 },
  { _text: 'Good team play, and they take the shot!', _announcer: 1 },
  { _text: 'Another solid shot on goal!', _announcer: 1 },
];

function random_commentary_for_event_type(type) {
  let use;
  if (type === CommentaryEvent.Idle) {
    use = IDLE_COMMENTARIES;
  } else if (type === CommentaryEvent.Fumbled) {
    use = FUMBLED_COMMENTARIES;
  } else if (type === CommentaryEvent.Interception) {
    use = INTERCEPTION_COMMENTARIES;
  } else if (type === CommentaryEvent.PassComplete) {
    use = PASS_COMPLETE_COMMENTARIES;
  } else if (type === CommentaryEvent.Block) {
    use = BLOCK_COMMENTARIES;
  } else if (type === CommentaryEvent.OutOfBounds) {
    use = OUT_OF_BOUNDS_COMMENTARIES;
  } else {
    use = SHOT_ON_GOAL_COMMENTARIES;
  }
  const idx = Math.min(use.length - 1, Math.floor(Util.randRange(0, use.length)));
  return use[idx];
}

export class InGameCommentaryManager {
  constructor(main) {
    this.main = main;
    this._do_tutorial = false;
    this._tutorial_has_issued_command = false;
    this._tutorial_has_passed_ball = false;

    this._last_event = CommentaryEvent.Idle;
    this._time_since_last_commentary = 0;
    this._time_since_last_important = 100;
    this._time_since_last_cheer = 0;
  }

  i_initialize() {
    this._time_since_last_important = 100;
  }

  i_update() {
    const ui = this.main.uiPanelGame;
    const lc = this.main.levelController;
    if (!ui || !lc) return;

    if (this._do_tutorial) {
      if (
        ui.can_take_message() &&
        lc.m_currentMode !== 'Opening' &&
        lc.m_currentMode !== 'GoalZoomOut'
      ) {
        const isTouch = Boolean(this.main.isTouchInput);
        const playerHasBall =
          lc.get_footballer_team(lc.nullableCurrentFootballerWithBall()) ===
          Team.PlayerTeam;
        if (!this._tutorial_has_issued_command) {
          if (lc.m_currentMode !== 'Timeout') {
            if (isTouch) {
              ui._chats.push_message(
                playerHasBall
                  ? 'You are BLUE! Attack RIGHT -> Tap field to run, tap PASS to throw!'
                  : 'You are BLUE! Attack RIGHT -> Tap TIMEOUT or a BLUE player to draw plays!',
                1
              );
            } else {
              ui._chats.push_message(
                'You are BLUE! Attack RIGHT -> Click a teammate or Space for tactics!',
                1
              );
            }
          } else {
            ui._chats.push_message(
              isTouch
                ? 'Drag BLUE players to draw run paths, then tap RESUME!'
                : 'Tap and drag teammates in timeout to give commands!',
              1
            );
          }
        } else if (!this._tutorial_has_passed_ball) {
          if (playerHasBall) {
            ui._chats.push_message(
              isTouch
                ? 'Tap PASS / SHOOT (or double-tap & hold) and drag to aim & throw!'
                : 'Double tap or Right-drag to aim and throw a pass!',
              1
            );
          }
        } else {
          if (lc.m_currentMode === 'GamePlay') {
            this._do_tutorial = false;
          }
        }
      }
    } else if (lc.m_currentMode !== 'GoalZoomOut') {
      this._i_update_commentary();
    }
  }

  _i_update_commentary() {
    const ui = this.main.uiPanelGame;
    if (!ui) return;

    this._time_since_last_commentary += 1;
    this._time_since_last_important += 1;
    this._time_since_last_cheer += 1;

    if (ui.can_take_message()) {
      if (this._last_event === CommentaryEvent.Idle) {
        if (this._time_since_last_commentary > 850) {
          const tar = random_commentary_for_event_type(this._last_event);
          ui._chats.push_message(tar._text, tar._announcer);
          this._time_since_last_commentary = 0;
          this._last_event = CommentaryEvent.Idle;
        }
      } else if (this._time_since_last_commentary > 200) {
        const tar = random_commentary_for_event_type(this._last_event);
        ui._chats.push_message(tar._text, tar._announcer);
        this._time_since_last_commentary = 0;
        this._last_event = CommentaryEvent.Idle;
      }
    }
  }

  notify_event(type, important = false) {
    if (this._last_event === CommentaryEvent.ShotOnGoal) return;
    this._last_event = type;

    if (important && this._time_since_last_important > 100) {
      const ui = this.main.uiPanelGame;
      ui?._chats.clear_messages();
      if (this._time_since_last_cheer > 500) {
        this.main.audioController?.PlayEffect('crowd');
        this._time_since_last_cheer = 0;
      }
      this._time_since_last_important = 0;
      this._time_since_last_commentary = 0;
      const tar = random_commentary_for_event_type(this._last_event);
      ui?._chats.push_message(tar._text, tar._announcer);
    }
  }

  notify_do_tutorial() {
    this._do_tutorial = true;
  }

  notify_tutorial_command_issued() {
    this._tutorial_has_issued_command = true;
  }

  notify_tutorial_pass_thrown() {
    this._tutorial_has_passed_ball = true;
  }

  notify_tutorial_just_pressed_space() {
    if (!this._tutorial_has_issued_command) {
      this.main.uiPanelGame?._chats.clear_messages();
    }
  }
}

export default InGameCommentaryManager;
