import { describe, expect, it } from "vitest";
import { applyAction, getClientView } from "../../shared/engine";
import {
  applyTutorialPlayerAction,
  computeTutorialBotAction,
  createTutorialGameState,
  getTutorialCoach,
} from "./tutorial";

function drainBotAndResolveChain(state: ReturnType<typeof createTutorialGameState>) {
  let guard = 0;
  while (guard++ < 40) {
    const botAct = computeTutorialBotAction(state);
    if (botAct) {
      const r = applyAction(state, 1, botAct);
      if (!r.ok) {
        applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "END" });
      }
      continue;
    }
    if (state.chain.length > 0 && state.prioritySeat === 0) {
      applyAction(state, 0, { type: "PASS_PRIORITY" });
      continue;
    }
    break;
  }
}

describe("Deep 3-Round Interactive Tutorial Duel & Sensei Bot", () => {
  it("runs scripted Rounds 1–3 with deterministic draws, highlights, shields, poison & ability", () => {
    const state = createTutorialGameState("Jonas", "preset:fire");
    expect(state.phase).toBe("SETUP_MULLIGAN");
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.button).toBe("mulligan_keep");

    // Setup 1: Mulligan
    expect(applyTutorialPlayerAction(state, 0, { type: "MULLIGAN", keep: true }).ok).toBe(true);
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.button).toBe("starter_self");

    // Setup 2: Starter
    expect(applyTutorialPlayerAction(state, 0, { type: "CHOOSE_STARTER", firstSeat: 0 }).ok).toBe(true);
    expect(getTutorialCoach(getClientView(state, 0), { pickedAttrs: [] }).highlight?.attrs).toEqual([
      "Wasser",
      "Wind",
    ]);
    expect(getTutorialCoach(getClientView(state, 0), { pickedAttrs: ["Wasser", "Wind"] }).highlight?.button).toBe(
      "attr_confirm"
    );

    // Setup 3: Attributes
    expect(applyTutorialPlayerAction(state, 0, { type: "PICK_ATTRIBUTES", attributes: ["Wasser", "Wind"] }).ok).toBe(
      true
    );
    drainBotAndResolveChain(state);
    expect(state.phase).toBe("DRAW");
    expect(state.turnNumber).toBe(1);
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.button).toBe("draw_pile");

    // Turn 1 Draw -> scripted Umwandlung in A-Hand
    expect(applyTutorialPlayerAction(state, 0, { type: "DRAW_PHASE_CARDS" }).ok).toBe(true);
    drainBotAndResolveChain(state);
    expect(state.phase).toBe("MAIN");
    expect(state.players[0].handA.map((c) => c.cardId)).toContain("item-umwandlung");

    // Step 5: Highlight Noelle -> Summon Noelle (Free)
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.handCardId).toBe("char-noelle");
    const noelle = state.players[0].handM.find((c) => c.cardId === "char-noelle")!;
    expect(
      applyTutorialPlayerAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: noelle.instanceId,
        zoneIndex: 0,
        useFreeSummon: true,
      }).ok
    ).toBe(true);
    drainBotAndResolveChain(state);

    // Step 6: Highlight Wendy -> Summon Wendy (60 HP budget)
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.handCardId).toBe("char-wendy");
    const wendy = state.players[0].handM.find((c) => c.cardId === "char-wendy")!;
    expect(
      applyTutorialPlayerAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: wendy.instanceId,
        zoneIndex: 1,
        useFreeSummon: false,
        hpPayments: [],
      }).ok
    ).toBe(true);
    drainBotAndResolveChain(state);

    // Step 7a: Highlight Meer -> Play Meer
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.handCardId).toBe("item-meer");
    const meer = state.players[0].handM.find((c) => c.cardId === "item-meer")!;
    expect(
      applyTutorialPlayerAction(state, 0, {
        type: "PLAY_ITEM",
        instanceId: meer.instanceId,
        fromHand: "M",
        itemZone: 0,
      }).ok
    ).toBe(true);
    drainBotAndResolveChain(state);

    // Step 7b: Highlight Redirect -> Play Redirect & Equip Noelle
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.handCardId).toBe("item-redirect");
    const redirect = state.players[0].handA.find((c) => c.cardId === "item-redirect")!;
    expect(
      applyTutorialPlayerAction(state, 0, {
        type: "PLAY_ITEM",
        instanceId: redirect.instanceId,
        fromHand: "A",
        itemZone: 1,
      }).ok
    ).toBe(true);
    drainBotAndResolveChain(state);
    if (state.pendingChoice && state.pendingChoice.seat === 0) {
      const noelleOpt = state.pendingChoice.options.find((o) => o.label.includes("Noelle"))!;
      expect(noelleOpt).toBeTruthy();
      expect(
        applyTutorialPlayerAction(state, 0, {
          type: "RESOLVE_CHOICE",
          choiceId: state.pendingChoice.id,
          optionId: noelleOpt.id,
        }).ok
      ).toBe(true);
      drainBotAndResolveChain(state);
    }

    // End Turn 1 -> Sensei Bot plays scripted Turn 2 (draws Gajeel, summons Sekke + Chelsea, Sekke shields, Chelsea forced onto Noelle via Redirect!)
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.button).toBe("phase_end");
    expect(applyTutorialPlayerAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "END" }).ok).toBe(true);

    let botGuard = 0;
    while (state.turnNumber < 3 && botGuard++ < 60) {
      if (state.prioritySeat === 1 || state.pendingChoice?.seat === 1) {
        const a = computeTutorialBotAction(state)!;
        const r = applyAction(state, 1, a);
        if (!r.ok) applyAction(state, 1, { type: "ADVANCE_PHASE", targetPhase: "END" });
      } else if (state.prioritySeat === 0) {
        applyAction(state, 0, { type: "PASS_PRIORITY" });
      } else {
        break;
      }
    }

    expect(state.turnNumber).toBe(3);
    expect(state.players[1].characters.some((c) => c?.cardId === "char-sekke")).toBe(true);
    expect(state.players[1].characters.some((c) => c?.cardId === "char-tonpa")).toBe(true);
    const botSekke = state.players[1].characters.find((c) => c?.cardId === "char-sekke")!;
    expect(botSekke.shields).toBeGreaterThanOrEqual(1);
    const myNoelle = state.players[0].characters.find((c) => c?.cardId === "char-noelle")!;
    expect(myNoelle.statuses).toContain("Vergiftung");

    // Round 2 (Turn 3) Draw -> scripted Kisame + Samehada!
    expect(applyTutorialPlayerAction(state, 0, { type: "DRAW_PHASE_CARDS" }).ok).toBe(true);
    drainBotAndResolveChain(state);
    expect(state.players[0].handM.map((c) => c.cardId)).toContain("char-kisame");
    expect(state.players[0].handA.map((c) => c.cardId)).toContain("item-samehada");

    // Step 9a: Coach highlights Noelle -> then ability_btn!
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.myCharZone).toBe(0);
    expect(
      getTutorialCoach(getClientView(state, 0), { selectedBoardChar: { seat: 0, zone: 0 } }).highlight?.button
    ).toBe("ability_btn");

    expect(applyTutorialPlayerAction(state, 0, { type: "ACTIVATE_ABILITY", charZone: 0 }).ok).toBe(true);
    drainBotAndResolveChain(state);

    // Step 9b: Coach now highlights Kisame -> Summon Kisame -> Enter Battle!
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.handCardId).toBe("char-kisame");
    const kisame = state.players[0].handM.find((c) => c.cardId === "char-kisame")!;
    expect(
      applyTutorialPlayerAction(state, 0, {
        type: "SUMMON_CHARACTER",
        instanceId: kisame.instanceId,
        zoneIndex: 2,
        useFreeSummon: true,
      }).ok
    ).toBe(true);
    drainBotAndResolveChain(state);

    expect(getTutorialCoach(getClientView(state, 0)).highlight?.button).toBe("phase_battle");
    expect(applyTutorialPlayerAction(state, 0, { type: "ADVANCE_PHASE", targetPhase: "BATTLE" }).ok).toBe(true);
    drainBotAndResolveChain(state);

    // Round 2 Battle: Noelle -> Tonpa (50 DMG), Wendy -> Tenryu no Hoko on Tonpa (K.O. -1 LP + AoE breaks Sekke shield!), Kisame -> Sekke!
    // 1. Noelle attacks Tonpa (Zone 1)
    const noelleStep = getTutorialCoach(getClientView(state, 0), {
      selectedBoardChar: { seat: 0, zone: 0 },
      pendingKind: "USE_MOVE",
    });
    expect(noelleStep.highlight?.oppCharZone).toBe(1); // Tonpa
    expect(
      applyTutorialPlayerAction(state, 0, {
        type: "USE_MOVE",
        charZone: 0,
        moveIndex: 0,
        targetSeat: 1,
        targetZone: 1,
      }).ok
    ).toBe(true);
    drainBotAndResolveChain(state);

    // 2. Wendy attacks opposite Tonpa with Tenryu no Hoko (Move 0) -> K.O. (-1 LP!) & AoE breaks Sekke's shield!
    const wendyMoveStep = getTutorialCoach(getClientView(state, 0), {
      selectedBoardChar: { seat: 0, zone: 1 },
    });
    expect(wendyMoveStep.highlight?.button).toBe("move_btn");
    expect(wendyMoveStep.highlight?.preferredMoveIndex).toBe(0); // Tenryu no Hoko
    const wendyTargetStep = getTutorialCoach(getClientView(state, 0), {
      selectedBoardChar: { seat: 0, zone: 1 },
      pendingKind: "USE_MOVE",
    });
    expect(wendyTargetStep.highlight?.oppCharZone).toBe(1); // Tonpa (opposite Zone 2!)
    expect(
      applyTutorialPlayerAction(state, 0, {
        type: "USE_MOVE",
        charZone: 1,
        moveIndex: 0,
        targetSeat: 1,
        targetZone: 1,
      }).ok
    ).toBe(true);
    drainBotAndResolveChain(state);
    expect(state.players[1].characters[1]).toBeNull(); // Tonpa K.O.!
    expect(state.players[1].characters[0]!.shields).toBe(0); // Sekke's shield broken by Wendy's AoE 1!

    // 3. Kisame attacks Sekke with Move 1 (Hieb)!
    const kisameMoveStep = getTutorialCoach(getClientView(state, 0), {
      selectedBoardChar: { seat: 0, zone: 2 },
    });
    expect(kisameMoveStep.highlight?.preferredMoveIndex).toBe(1); // Hieb
    const kisameTargetStep = getTutorialCoach(getClientView(state, 0), {
      selectedBoardChar: { seat: 0, zone: 2 },
      pendingKind: "USE_MOVE",
    });
    expect(kisameTargetStep.highlight?.oppCharZone).toBe(0); // Sekke
    expect(
      applyTutorialPlayerAction(state, 0, {
        type: "USE_MOVE",
        charZone: 2,
        moveIndex: 1,
        targetSeat: 1,
        targetZone: 0,
      }).ok
    ).toBe(true);
    drainBotAndResolveChain(state);

    // All moves done -> Battle End highlighted!
    expect(getTutorialCoach(getClientView(state, 0)).highlight?.button).toBe("phase_end");
  });
});
