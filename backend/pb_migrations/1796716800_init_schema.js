/// <reference path="../pb_data/types.d.ts" />

// Schema iniziale di Palestra.
//
// Convenzioni comuni a tutte le collection (concordate con la PWA per la sync):
// - id generato dal client (15 caratteri [a-z0-9], formato PocketBase);
// - owner: relation a users, ogni record appartiene a un solo utente;
// - deleted: soft delete, così le cancellazioni si propagano agli altri dispositivi;
// - created/updated: autodate, la PWA fa pull incrementale con `updated > lastSync`.
//
// Regole: si legge e si scrive solo ciò che ha owner = utente autenticato, e le
// relation possono puntare solo a record dello stesso utente.

const AUTH = "@request.auth.id != ''";
const OWNED = `${AUTH} && owner = @request.auth.id`;
const OWNER_ON_CREATE = `${AUTH} && @request.body.owner = @request.auth.id`;
const OWNER_UNCHANGED = "(@request.body.owner:isset = false || @request.body.owner = @request.auth.id)";

// Se il campo relation è nel body, deve puntare a record dell'utente.
function relOwned(field, optional) {
  const check = `@request.body.${field}.owner = @request.auth.id`;
  const empty = optional ? ` || @request.body.${field} = ''` : "";
  return `(@request.body.${field}:isset = false${empty} || ${check})`;
}

function rules(relChecks) {
  const extra = relChecks.length ? " && " + relChecks.join(" && ") : "";
  return {
    listRule: OWNED,
    viewRule: OWNED,
    createRule: OWNER_ON_CREATE + extra,
    updateRule: `${OWNED} && ${OWNER_UNCHANGED}${extra}`,
    deleteRule: OWNED,
  };
}

function commonFields(usersId) {
  return [
    {
      type: "relation",
      name: "owner",
      required: true,
      collectionId: usersId,
      maxSelect: 1,
      cascadeDelete: true,
    },
    { type: "bool", name: "deleted" },
  ];
}

const AUTODATES = [
  { type: "autodate", name: "created", onCreate: true, onUpdate: false },
  { type: "autodate", name: "updated", onCreate: true, onUpdate: true },
];

function syncIndexes(name) {
  return [
    `CREATE INDEX idx_${name}_owner_updated ON ${name} (owner, updated)`,
  ];
}

migrate((app) => {
  const users = app.findCollectionByNameOrId("users");

  // App mono-utente: niente registrazione pubblica. L'utente si crea dalla
  // dashboard da superuser. Ognuno vede e modifica solo il proprio account.
  users.createRule = null;
  users.listRule = "id = @request.auth.id";
  users.viewRule = "id = @request.auth.id";
  users.updateRule = "id = @request.auth.id";
  users.deleteRule = null;
  app.save(users);

  const exercises = new Collection({
    type: "base",
    name: "exercises",
    ...rules([]),
    fields: [
      ...commonFields(users.id),
      { type: "text", name: "name", required: true, max: 200 },
      { type: "text", name: "muscle_group", max: 100 },
      ...AUTODATES,
    ],
    indexes: syncIndexes("exercises"),
  });
  app.save(exercises);

  const routines = new Collection({
    type: "base",
    name: "routines",
    ...rules([relOwned("exercises", true)]),
    fields: [
      ...commonFields(users.id),
      { type: "text", name: "name", required: true, max: 200 },
      // Relation multipla: PocketBase conserva l'ordine degli id, che è
      // l'ordine degli esercizi nella routine.
      {
        type: "relation",
        name: "exercises",
        collectionId: exercises.id,
        maxSelect: 999,
        cascadeDelete: false,
      },
      ...AUTODATES,
    ],
    indexes: syncIndexes("routines"),
  });
  app.save(routines);

  const workouts = new Collection({
    type: "base",
    name: "workouts",
    ...rules([relOwned("routine", true)]),
    fields: [
      ...commonFields(users.id),
      { type: "date", name: "started_at", required: true },
      // Vuoto = allenamento in corso. La durata si calcola da started_at/ended_at.
      { type: "date", name: "ended_at" },
      { type: "text", name: "notes", max: 5000 },
      {
        type: "relation",
        name: "routine",
        collectionId: routines.id,
        maxSelect: 1,
        cascadeDelete: false,
      },
      ...AUTODATES,
    ],
    indexes: [
      ...syncIndexes("workouts"),
      "CREATE INDEX idx_workouts_owner_started ON workouts (owner, started_at)",
    ],
  });
  app.save(workouts);

  const sets = new Collection({
    type: "base",
    name: "sets",
    ...rules([relOwned("workout", false), relOwned("exercise", false)]),
    fields: [
      ...commonFields(users.id),
      {
        type: "relation",
        name: "workout",
        required: true,
        collectionId: workouts.id,
        maxSelect: 1,
        cascadeDelete: true,
      },
      {
        type: "relation",
        name: "exercise",
        required: true,
        collectionId: exercises.id,
        maxSelect: 1,
        cascadeDelete: false,
      },
      // Ordine della serie dentro l'allenamento.
      { type: "number", name: "position", onlyInt: true, min: 0 },
      // Kg. 0 = corpo libero.
      { type: "number", name: "weight", min: 0 },
      { type: "number", name: "reps", onlyInt: true, min: 0 },
      { type: "number", name: "rpe", min: 1, max: 10 },
      { type: "date", name: "done_at" },
      ...AUTODATES,
    ],
    indexes: [
      ...syncIndexes("sets"),
      "CREATE INDEX idx_sets_workout ON sets (workout, position)",
      "CREATE INDEX idx_sets_exercise ON sets (exercise)",
    ],
  });
  app.save(sets);
}, (app) => {
  for (const name of ["sets", "workouts", "routines", "exercises"]) {
    app.delete(app.findCollectionByNameOrId(name));
  }
  const users = app.findCollectionByNameOrId("users");
  users.createRule = "";
  users.listRule = "id = @request.auth.id";
  users.viewRule = "id = @request.auth.id";
  users.updateRule = "id = @request.auth.id";
  users.deleteRule = "id = @request.auth.id";
  app.save(users);
});
