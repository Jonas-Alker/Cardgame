import { describe, expect, it } from "vitest";
import { applyAction, getClientView } from "../../shared/engine";
import {
  applyTutorialPlayerAction,
  computeTutorialBotAction,
  createTutorialGameState,
  getTutorialCoach,
} from "./tutorial";

describe("Interactive Tutorial Duel & Sensei Bot", () => {
  it("runs smoothly from Mulligan through Turn 1, Sensei Bot Turn 2, and Turn 3 Battle", () => {
    const state = createTutorialGameState("Jonas", "preset:fire");
    expect(state.phase).toBe("SETUP_MULLIGAN");
    expect(state.players[0].handM.map((c) => c.cardId)).toContain("char-noelle");
    expect(state.players[0].handA.map((c) => c.cardId)).toContain("item-samehada");
    expect(getTutorialCoach(getClientView(state, 0)).step).toBe(1);

    // Step 1: Keep opening hand
    expect(applyTutorialPlayerAction(state, 0, { type: "MULLIGAN", keep: true }).ok).toBe(true);
    expect(state.phase).toBe("SETUP_STARTER");
    expect(getTutorialCoach(getClientView(state, 0)).step).toBe(2);

    // Step 2: Choose self to start
    expect(applyTutorialPlayerAction(state, 0, { type: "CHOOSE_STARTER", firstSeat: 0 }).ok).toBe(true);
    expect(state.phase).toBe("SETUP_ATTRIBUTES");
    expect(getTutorialCoach(getClientView(state, 0)).step).toBe(3);

    // Step 3: Pick Wasser & Wind -> Bot automatically picks Metall & Gift
    expect(applyAction(state, 0, { type: "PICK_ATTRIBUTES", attributes: ["Wasser", "Wind"] }).ok).toBe(true);
    const botAttrAction = computeTutorialBotAction(state);
    expect(botAttrAction?.type).toBe("PICK_ATTRIBUTES");
    expect(applyAction(state, 1, botAttrAction!).ok).toBe(true);
    expect(state.phase).toBe("DRAW");
    expect(state.turnNumber).toBe(1);
    expect(getTutorialCoach(getClientView(state, 0)).step).toBe(4);

    // Step 4: Draw Turn 1 A-Card (+ let Bot pass any reaction priority)
    expect(applyAction(state, 0, { type: "DRAW_PHASE_CARDS" }).ok).toBe(true);
    let drawGuard = 0;
    while (computeTutorialBotAction(state) && drawGuard++ < 10) {
      expect(applyAction(state, 1, computeTutorialBotAction(state)!).ok).toBe(true);
    }
    expect(state.phase).toBe("MAIN");
    expect(getTutorialCoach(getClientView(state, 0)).step).toBe(5);

    // Step 5: Summon Noelle via Free Summon
    const noelle = state.players[0].handM.find((c) => c.cardId === "char-noelle")!;
    expect(
      applyAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: noelle.instanceId,
        zoneIndex: 0,
        useFreeSummon: true,
      }).ok
    ).toBe(true);

    // Let Bot pass any reaction priority
    let guard = 0;
    while (computeTutorialBotAction(state) && guard++ < 15) {
      const a = computeTutorialBotAction(state)!;
      expect(applyAction(state, 1, a).ok).toBe(true);
    }
    if (state.chain.length > 0 && state.prioritySeat === 0) {
      applyAction(state, 0, { type: "PASS_PRIORITY" });
    }
    while (computeTutorialBotAction(state) && guard++ < 30) {
      const a = computeTutorialBotAction(state)!;
      expect(applyAction(state, 1, a).ok).toBe(true);
    }

    expect(getTutorialCoach(getClientView(state, 0)).step).toBe(6);

    // Step 6: Play Meer on Item Zone 0
    const meer = state.players[0].handM.find((c) => c.cardId === "item-meer")!;
    expect(
      applyAction(state, 0, {
        type: "PLAY_ITEM",
        instanceId: meer.instanceId,
        fromHand: "M",
        itemZone: 0,
      }).ok
    ).toBe(true);
    // Resolve chain
    guard = 0;
    while ((state.chain.length > 0 || state.prioritySeat === 1) && guard++ < 20) {
      if (state.prioritySeat === 1) {
        const a = computeTutorialBotAction(state)!;
        expect(applyAction(state, 1, a).ok).toBe(true);
      } else {
        expect(applyAction(state, 0, { type: "PASS_PRIORITY" }).ok).toBe(true);
      }
    }

    // End Turn 1 -> Sensei Bot plays full Turn 2 -> Returns to Player Turn 3!
    expect(applyAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" }).ok).toBe(true);
    guard = 0;
    while (state.turnNumber < 3 && guard++ < 40) {
      if (state.prioritySeat === 1 || state.pendingChoice?.seat === 1) {
        const a = computeTutorialBotAction(state);
        expect(a).not.toBeNull();
        const r = applyAction(state, 1, a!);
        if (!r.ok) {
          applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "END" });
        }
      } else if (state.prioritySeat === 0) {
        applyAction(state, 0, { type: "PASS_PRIORITY" });
      } else {
        break;
      }
    }

    expect(state.turnNumber).toBe(3);
    expect(state.activeSeat).toBe(0);
    expect(state.players[1].characters.some(Boolean)).toBe(true);
  });
});
