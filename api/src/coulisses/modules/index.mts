// Les modules des Coulisses, côté serveur. Une ligne par module.
import type { ModuleServeur } from '../noyau.mts';
import { maintenant } from './maintenant.mts';

export const MODULES: readonly ModuleServeur[] = [maintenant];
