// Les modules des Coulisses, côté écran. Une ligne par module, rien d'autre à toucher (ADR-0018).
import appel from './appel/module.js';
import candidatures from './candidatures/module.js';
import cv from './cv/module.js';
import entretiens from './entretiens/module.js';
import messages from './messages/module.js';
import rendezVous from './rendez-vous/module.js';
import parcours from './parcours/module.js';

export const MODULES = [candidatures, cv, entretiens, rendezVous, parcours, messages, appel];
