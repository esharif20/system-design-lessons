// The approaches are the answers: they open once the design passes, or when the learner asks. A
// failed run keeps them hidden (it used to reveal them all, even on the untouched start design).
export const showApproaches = (passed: boolean | undefined, asked: boolean): boolean => passed === true || asked;
