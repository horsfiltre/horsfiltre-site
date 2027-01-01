// Prix de l'accompagnement, décidé le 30 décembre 2026. Une seule formule, utilisée par les conditions de vente, Les Coulisses et les tests :
// 50 € à la remise du premier CV, non rendus ; puis, en cas de signature, 15 % du premier salaire brut mensuel, 350 € au plus.
// Les 50 € s'ajoutent : 400 € au maximum. L'orientation est à part : 400 €.
export const MISE_EN_ROUTE_EUROS = 50;
export const TAUX = 0.15;
export const PLAFOND_SIGNATURE_EUROS = 350;
export const MAXIMUM_EUROS = MISE_EN_ROUTE_EUROS + PLAFOND_SIGNATURE_EUROS;
export const ORIENTATION_EUROS = 400;

export type Prix = { total: number; dejaVerse: number; aLaSignature: number };

export function calculerPrix(salaireBrutMensuelEuros: number): Prix {
  if (!Number.isFinite(salaireBrutMensuelEuros) || salaireBrutMensuelEuros < 0) throw new RangeError('Salaire invalide');
  const aLaSignature = Math.min(Math.round(salaireBrutMensuelEuros * TAUX), PLAFOND_SIGNATURE_EUROS);
  return { total: MISE_EN_ROUTE_EUROS + aLaSignature, dejaVerse: MISE_EN_ROUTE_EUROS, aLaSignature };
}
