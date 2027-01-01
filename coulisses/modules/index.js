// Les modules des Coulisses, côté écran. Une ligne par module, rien d'autre à toucher (ADR-0018).
import appel from './appel/module.js';
import candidatures from './candidatures/module.js';
import maintenant from './maintenant/module.js';

export const MODULES = [maintenant, candidatures, appel];
