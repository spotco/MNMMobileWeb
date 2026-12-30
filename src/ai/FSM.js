/**
 * Port of Assets/Scripts/Ai/FSM.cs and Assets/Scripts/Ai/FSMState.cs
 */

export class FSMState {
  get Name() {
    return this.constructor.name;
  }

  Enter(_entity) {}

  Execute(_entity, _dt) {}

  Exit(_entity) {}
}

export class FiniteStateMachine {
  constructor() {
    this._owner = null;
    this._currentState = null;
    this._previousState = null;
  }

  get CurrentState() {
    return this._currentState;
  }

  get PreviousState() {
    return this._previousState;
  }

  Awake() {
    this._currentState = null;
    this._previousState = null;
  }

  Configure(owner, initialState) {
    this._owner = owner;
    this.ChangeState(initialState);
  }

  Update(dt) {
    if (this._currentState != null) {
      this._currentState.Execute(this._owner, dt);
    }
  }

  ChangeState(newState) {
    this._previousState = this._currentState;

    if (this._currentState != null) {
      this._currentState.Exit(this._owner);
    }

    this._currentState = newState;

    if (this._currentState != null) {
      this._currentState.Enter(this._owner);
    }
  }
}
