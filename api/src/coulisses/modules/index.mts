// Les modules des Coulisses, côté serveur. Une ligne par module.
import type { ModuleServeur } from '../noyau.mts';
import { appel } from './appel.mts';
import { candidatures } from './candidatures.mts';
import { maintenant } from './maintenant.mts';

export const MODULES: readonly ModuleServeur[] = [maintenant, candidatures, appel];
