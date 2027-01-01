// Les modules des Coulisses, côté serveur. Une ligne par module.
import type { ModuleServeur } from '../noyau.mts';
import { appel } from './appel.mts';
import { candidatures } from './candidatures.mts';
import { cv } from './cv.mts';
import { entretiens } from './entretiens.mts';
import { messages } from './messages.mts';
import { parcours } from './parcours.mts';

export const MODULES: readonly ModuleServeur[] = [candidatures, cv, entretiens, parcours, messages, appel];
