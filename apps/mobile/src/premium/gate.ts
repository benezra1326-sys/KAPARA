/**
 * Choosing gender and city (Pour toi, Live, Mes préférences) is for paid
 * plans (Avishay, 2/12). The premium store keeps this flag up to date so code
 * outside React (local demo data) applies the same rule as the database.
 */
let chooses = false;
export const setChoosesFilters = (v: boolean) => { chooses = v; };
export const choosesFilters = () => chooses;
