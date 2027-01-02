// Bibliothèque Emscripten : tout ce qui toucherait au dehors n'existe pas dans le moteur. Lancer un programme (\write18, mktexpk),
// ouvrir une connexion, créer un tuyau : ces appels rendent une erreur, quoi que demande le code compilé.
mergeInto(LibraryManager.library, {
  system: function () { return -1; }, system__sig: 'ii',
  __syscall_socket: function () { return -1; }, __syscall_connect: function () { return -1; }, __syscall_pipe: function () { return -1; }, __syscall_ioctl: function () { return -25; },
  __syscall_socket__deps: [], __syscall_connect__deps: [],
});
