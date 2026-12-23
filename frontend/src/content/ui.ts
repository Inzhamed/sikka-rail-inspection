/**
 * Every word the app shows, by screen and state. The landing page has its own file (landing.ts).
 *
 * Strings with values are functions, so word order can change with the language. A French version
 * is a second object of type `UiCopy`. Class, severity and status keys are the API's own values.
 * Voice and terms: docs/brand.md.
 */

const plural = (count: number, one: string, many = `${one}s`) => `${count} ${count === 1 ? one : many}`;
/** Waits come from Retry-After. Past an hour and a half, minutes stop being useful. */
const wait = (minutes: number) => (minutes < 90 ? plural(minutes, "minute") : plural(Math.round(minutes / 60), "hour"));
const percent = (share: number) => `${Math.round(share * 100)}%`;

export const ui = {
  app: {
    name: "Sikka",
    skipToContent: "Skip to content",
  },

  nav: {
    label: "Main",
    map: "Map",
    inspect: "Inspect",
    defects: "Defects",
    reports: "Reports",
    users: "Users",
    settings: "Settings",
    about: "About the project",
    code: "Code",
    signIn: "Sign in",
    signOut: "Sign out",
    leaveDemo: "Leave the demo",
    openMenu: "Open menu",
    theme: "Theme",
    themes: { light: "Light", dark: "Dark", system: "Same as device" },
  },

  common: {
    loading: "Loading",
    retry: "Retry",
    close: "Close",
    back: "Back",
    more: "More details",
    less: "Fewer details",
    optional: "optional",
    unknown: "Unknown",
    sampleRecord: "Sample record",
    near: (place: string) => `near ${place}`,
    distanceFrom: (km: number, place: string) => `${km} km from ${place}`,
    kilometre: (km: number) => `km ${km}`,
  },

  /** The free server sleeps when idle. Everything stored with the site keeps working meanwhile. */
  server: {
    /** Names the line under the top bar of a phone. */
    label: "Where the data comes from",
    starting: "The server is starting. This can take a minute.",
    startingWithRecords: "The server is starting. This can take a minute. Meanwhile you see stored sample records.",
    photoWaiting: "The server is starting. Your photo is next and will be inspected as soon as it is ready.",
    offline: "No connection to the server.",
    offlineWithRecords: "No connection to the server. You see stored sample records.",
  },

  demo: {
    notice: (hours: number) =>
      `Sample records. Other visitors can't see what you save here, and it is deleted after ${plural(hours, "hour")}.`,
    noticeShort: "Sample records",
    aboutLink: "What is this?",
    about:
      "The photos and the damage found in them are real model output. The places, dates and repairs are made up for the demo.",
    starting: "Starting the demo",
    sampleReadOnly: "This is a sample record, so it can't be changed. Inspect a photo to save one of your own.",
    renewed: "Your demo session ended, so we started a new one.",
    expiresIn: (hours: number) => (hours < 1 ? "Deleted within the hour" : `Deleted in ${plural(hours, "hour")}`),
  },

  /** Keys are the labels the defect model returns. */
  classes: {
    Squats: {
      name: "Squat",
      explanation:
        "A small depression in the running surface, caused by repeated wheel contact. It can grow into a crack.",
    },
    SSquats: {
      name: "Squat cluster",
      explanation: "Squat damage spread over a large part of the running surface.",
      caveat: "The dataset doesn't define this label. The name is our reading of its photos.",
    },
    Joint: {
      name: "Rail joint",
      explanation: "The bolted gap between two rails. A normal part of the track, and a point to check regularly.",
    },
    Healthy: {
      name: "Healthy rail",
      explanation: "No damage visible on the rail head.",
    },
  },

  /** Keys are API values. `low` reads "Monitor" because it is used for joints, which are not damage. */
  severity: {
    label: "Severity",
    critical: "Critical",
    high: "High",
    medium: "Medium",
    low: "Monitor",
  },

  status: {
    label: "Status",
    pending: "Pending",
    scheduled: "Scheduled",
    "in-progress": "In progress",
    resolved: "Resolved",
    /** A person looked, and there is nothing there. */
    "false-alarm": "False alarm",
  },

  /** Keys are the API's `verdict` values. `label` is the short form for tags and lists. */
  verdict: {
    damage: {
      label: "Needs repair",
      title: (className: string) => `${className} found`,
      body: "Damage that needs repair. Check the photo yourself before you plan work.",
    },
    joint: {
      label: "Monitor",
      title: (className: string) => `${className} found`,
      body: "Joints are a normal part of the track. Check it regularly.",
    },
    healthy: {
      label: "No damage found",
      title: "No damage found in this photo",
      body: "The model can miss damage, so look at the photo yourself.",
    },
    nothing_found: {
      label: "No result",
      title: "No rail surface recognised",
      body: "Take the photo from above, closer to the rail head.",
    },
  },

  inspect: {
    title: "Inspect a photo",
    action: "Inspect a rail photo",
    takePhoto: "Take a photo",
    chooseFile: "Choose a file",
    drop: "Drop a photo here, or paste one",
    formats: (maxMb: number) => `JPG, PNG or WebP, up to ${maxMb} MB.`,
    tip: "Works best from above, close to the rail head.",
    sampleFrame: (title: string) => `Inspect the test photo: ${title}`,
    samplesMissing: "The test photos did not load. You can still use your own photo.",
    changePhoto: "Change photo",
    inspecting: "Inspecting the photo",
    inspectingFor: (seconds: number) => `Inspecting the photo, ${plural(seconds, "second")} so far`,
    inspectAgain: "Inspect again",

    storedLabel: "Stored result",
    storedExplanation:
      "The model produced this result earlier. It ships with the site, so it loads without the server.",

    score: (confidence: number) => `Model score ${percent(confidence)}`,
    scoreExplanation: (threshold: number) =>
      `How sure the model is, not how bad the damage is. Results under ${percent(threshold)} are not shown.`,

    viewPhoto: "Photo",
    viewCloseUp: "Close-up",
    closeUpCaption: "What the model looked at",
    photoAlt: (finding: string) => `Rail photo. ${finding}.`,

    howDecided: "How it decided",
    railCropped: "The rail was found and cropped out of the photo.",
    railCroppedAndTurned: "The rail was found, cropped out and turned upright.",
    railSkipped: "The photo is a close-up of the rail, so all of it was used.",
    railNotFound: "No rail was found, so the whole photo was used.",
    noRail: "Nothing in this photo looked like the surface of a rail, so the model did not look for damage.",
    timing: (ms: number) => `${Math.round(ms)} ms on the server`,
    cropSetting: "Rail crop",
    cropOptions: {
      auto: { name: "Automatic", help: "Uses close-ups whole. Crops other photos to the rail." },
      always: { name: "Always", help: "Crops every photo, even when it is not sure there is a rail." },
      never: { name: "Never", help: "Uses the whole photo." },
    },

    placeOnMap: "Place on the map",
    where: "Where was it?",
    locationHint: "Tap the map where you took the photo, or type the coordinates.",
    locationFromSample: "A made-up place for this test photo. You can move it.",
    useMyLocation: "Use my location",
    locationDenied: "Location access is off. Tap the map or type the coordinates.",
    latitude: "Latitude",
    longitude: "Longitude",
    track: "Line",
    kilometre: "Kilometre",
    note: "Note",
    notePlaceholder: "What should the repair team know?",
    latitudeInvalid: "Latitude is a number from -90 to 90.",
    longitudeInvalid: "Longitude is a number from -180 to 180.",
    locationMissing: "Set a location first.",
    save: "Save defect",
    saving: "Saving defect",
    /** A joint is not a defect. */
    saveJoint: "Save joint",
    savingJoint: "Saving joint",
  },

  map: {
    title: "Map",
    /** "12 open", or "2 of 12 open" when other filters hide some of them. `what` is the status that is shown. */
    count: (shown: number, total: number, what: string) =>
      `${shown === total ? total : `${shown} of ${total}`} ${what.toLowerCase()}`,
    allStatuses: "findings",
    detail: "Finding",
    severityBar: "Filter by severity",
    sort: "Order",
    worstFirst: "Worst first",
    newestFirst: "Newest first",
    listLabel: "Defects on the map",
    mapLabel: "Map of defects on Algeria's rail network",
    markerLabel: (defect: string, severity: string, status: string) => `${defect}, ${severity}, ${status}`,
    zoomForStreets: "Zoom in for streets",
    zoomIn: "Zoom in",
    zoomOut: "Zoom out",
    wholeNetwork: "Show the whole network",
    empty: "No open defects. Inspect a photo to add one.",
    alerts: "Alerts",
    alertsUnread: (count: number) => `Alerts, ${count} unread`,
    alertsEmpty: "No urgent defects this week.",
    alertsMarkRead: "Mark as read",
  },

  defect: {
    repair: "Repair",
    place: "Place",
    record: "Record",
    demoRecord: "Demo record",
    location: "Line",
    coordinates: "Coordinates",
    found: "Found",
    planned: "Planned for",
    team: "Team",
    teamPlaceholder: "No team yet",
    addedBy: "Added by",
    notes: "Notes",
    notesEmpty: "No notes yet.",
    notePlaceholder: "Add a note for the team",
    addNote: "Add note",
    history: "History",
    schedule: "Schedule repair",
    start: "Start repair",
    resolve: "Mark as resolved",
    /** Moves a started repair back to scheduled. */
    reschedule: "Reschedule repair",
    /** Moves a scheduled repair back to pending. */
    unschedule: "Unschedule repair",
    falseAlarm: "Mark as false alarm",
    reopen: "Reopen defect",
    fileReport: "File report",
    delete: "Delete defect",
  },

  defects: {
    title: "Defects",
    search: "Search",
    searchPlaceholder: "City, line, team or type",
    filter: "Filter",
    filterActive: (count: number) => `Filter, ${count} active`,
    type: "Type",
    dateRange: "Found",
    anyType: "All types",
    anySeverity: "All severities",
    anyStatus: "All statuses",
    near: "Place",
    nearCity: (city: string) => `Near ${city}`,
    anyDate: "Any time",
    anyPlace: "All places",
    open: "Open",
    openAndClosed: "Open and closed",
    lastDays: (days: number) => `Last ${plural(days, "day")}`,
    count: (shown: number, total: number) =>
      shown === total ? plural(total, "finding") : `${shown} of ${plural(total, "finding")}`,
    noMatch: "No findings match.",
    clearFilters: "Clear filters",
    empty: "No defects yet. Inspect a photo to add one.",
    exportCsv: "Export CSV",
    /** For demo visitors, whose own defects sit between the sample records. */
    yours: "Saved by you",
    columns: {
      photo: "Photo",
      defect: "Finding",
      severity: "Severity",
      status: "Status",
      where: "Where",
      when: "Found",
    },
  },

  reports: {
    title: "Reports",
    newReport: "File a report",
    defect: "Finding",
    chooseDefect: "Choose an open finding",
    nothingToReport: "A report is about a finding you saved. Inspect a photo and save what it finds first.",
    reportTitle: "Title",
    defaultTitle: (defect: string, place: string) => `${defect} repair, ${place}`,
    workDone: "Work done",
    technician: "Technician or team",
    timeSpent: "Time spent",
    timePlaceholder: "3 hours",
    materials: "Materials used",
    observations: "Observations",
    markResolved: "Mark the defect as resolved",
    /** Before a finding has been chosen. */
    markDone: "Mark the finding as resolved",
    submit: "File report",
    submitting: "Filing report",
    recent: "Recent reports",
    empty: "No reports yet. File one after a repair.",
    print: "Print report",
    all: "All reports",
    sheet: "Repair report",
    sampleSheet: "Sample report. The work, the team and the dates are made up.",
    unwritten: "Not filled in.",
    chooseDefectFirst: "Choose what you worked on.",
    titleMissing: "Give the report a title.",
    technicianMissing: "Say who did the work.",
    filedBy: (person: string) => `Filed by ${person}`,
  },

  login: {
    title: "Sign in",
    openDemo: "Open the demo",
    demoHint: "No account needed.",
    staff: "Staff",
    email: "Email",
    password: "Password",
    submit: "Sign in",
    submitting: "Signing in",
    wrongCredentials: "This email and password don't match. Check both and try again.",
    demoDisabled: "The demo is switched off on this server.",
    signInAgain: "Your session ended. Sign in to continue.",
    passwordChanged: "Password changed. This ended all your sessions, so sign in again with the new one.",
  },

  users: {
    title: "Users",
    intro: "People who can sign in here. Demo visitors don't need an account.",
    add: "Add user",
    edit: "Edit user",
    editShort: "Edit",
    cancel: "Cancel",
    save: "Save user",
    name: "Name",
    email: "Email",
    role: "Role",
    password: "Password",
    newPassword: "New password",
    newPasswordHint: "Leave empty to keep the current password.",
    roles: { admin: "Admin", technician: "Technician", demo: "Demo visitor" },
    roleHelp: {
      admin: "Can manage users and delete defects.",
      technician: "Can inspect photos, update defects and file reports.",
    },
    you: "You",
    joined: "Added",
    joinedOn: (date: string) => `added ${date}`,
    endsSessions: "A new password or role signs this person out everywhere.",
    ownSession: "A new password or role ends your own session. You will have to sign in again.",
  },

  settings: {
    title: "Settings",
    profile: "Profile",
    profileHint: "Your name appears on the defects, notes and reports you add.",
    saveProfile: "Save profile",
    passwordSection: "Password",
    currentPassword: "Current password",
    newPassword: "New password",
    confirmPassword: "New password again",
    passwordHint: (min: number) => `At least ${min} characters.`,
    passwordTooLong: "This password is too long. Use at most 72 characters. Accented letters count double.",
    passwordMismatch: "The two new passwords are different.",
    changePassword: "Change password",
    endsSessions: "Changing it ends all your sessions, this one too. You then sign in with the new password.",
    appearance: "Appearance",
  },

  /** Titles name the action and what happens next. Buttons repeat the verb. */
  confirm: {
    deleteDefect: {
      title: (defect: string, place: string) => `Delete this ${defect.toLowerCase()} ${place}?`,
      body: "Its photo and reports are deleted too. This can't be undone.",
      confirm: "Delete defect",
      cancel: "Keep defect",
    },
    deleteUser: {
      title: (name: string) => `Delete ${name}'s account?`,
      body: "They lose access immediately. Defects and reports they added stay.",
      confirm: "Delete account",
      cancel: "Keep account",
    },
  },

  /** Same verb as the button that caused it. */
  toast: {
    defectSaved: "Defect saved",
    jointSaved: "Joint saved",
    repairScheduled: "Repair scheduled",
    repairStarted: "Repair started",
    repairRescheduled: "Repair rescheduled",
    repairUnscheduled: "Repair unscheduled",
    defectResolved: "Defect marked as resolved",
    defectReopened: "Defect reopened",
    falseAlarm: "Marked as false alarm",
    defectDeleted: "Defect deleted",
    severityChanged: (severity: string) => `Severity changed to ${severity}`,
    teamChanged: (team: string) => (team ? `Team changed to ${team}` : "Team removed"),
    dateChanged: (date: string | null) => (date ? `Repair planned for ${date}` : "Planned date removed"),
    noteAdded: "Note added",
    reportFiled: "Report filed",
    reportFiledAndResolved: "Report filed, defect marked as resolved",
    userAdded: "User added",
    userSaved: "User saved",
    accountDeleted: "Account deleted",
    profileSaved: "Profile saved",
    csvExported: "CSV exported",
  },

  /** Say what happened, then what to do. Pick the specific message first, `byStatus` as fallback. */
  errors: {
    /** What the visitor was doing, in front of the reason: "The defect was not saved. No connection" */
    failed: {
      inspect: "The photo was not inspected.",
      saveDefect: "The defect was not saved.",
      saveJoint: "The joint was not saved.",
      updateDefect: "The change was not saved.",
      deleteDefect: "The record was not deleted.",
      addNote: "The note was not added.",
      fileReport: "The report was not filed.",
      saveUser: "The user was not saved.",
      deleteUser: "The account was not deleted.",
      saveProfile: "The profile was not saved.",
      changePassword: "The password was not changed.",
      startDemo: "The demo did not start.",
      loadDefects: "The defects did not load.",
      loadDefect: "This defect did not load.",
      loadReports: "The reports did not load.",
      loadUsers: "The users did not load.",
      loadPhoto: "The photo did not load.",
    },

    byStatus: {
      400: "The server could not read this request. Check what you typed and try again.",
      401: "Your session ended. Sign in to continue.",
      403: "Your account can't do this. Ask an admin.",
      404: "This page or record doesn't exist, or it has been deleted.",
      409: "Someone changed this before you. Refresh to see the latest version.",
      413: "This file is too large. Choose a smaller one.",
      415: "This file is not a JPG, PNG or WebP photo. Choose another photo.",
      422: "Some values are not valid. Check the form and try again.",
      429: (minutes: number) => `Too many attempts. Try again in ${wait(minutes)}.`,
      503: (seconds: number) => `The server is busy. Try again in ${plural(seconds, "second")}.`,
    },
    offline: "No connection to the server. Check your connection and retry.",
    timeout: "The server took too long to answer. Retry.",
    unknown: "Something went wrong on the server. Retry, and if it happens again, reload the page.",

    /** Inspect: every one of these keeps the photo on screen. */
    photo: {
      offline: "No connection to the server. Your photo is still here.",
      timeout: "The server took too long to answer. Your photo is still here.",
      tooLarge: (maxMb: number) => `This photo is over ${maxMb} MB. Choose a smaller one.`,
      notAPhoto: "This file is not a JPG, PNG or WebP photo. Choose another photo.",
      badSize: "This photo is too small, too narrow or too complex to inspect. Choose another photo.",
      /** Longer than an hour means the demo's daily limit, shared by all visitors. */
      quota: (minutes: number, perHour?: number) =>
        minutes > 60
          ? `The demo has reached its photo limit for today. Try again in ${wait(minutes)}. The test photos still work.`
          : `You have used ${perHour === undefined ? "all the photos" : `the ${plural(perHour, "photo")}`} allowed per hour. Try again in ${wait(minutes)}.`,
      queueFull: (seconds: number) =>
        `Other photos are being inspected first. Your photo is still here. Try again in ${plural(seconds, "second")}.`,
      expired: "This result is too old to save. Inspect the photo again, it is still here.",
      nothingToSave: "There is no defect in this result, so there is nothing to save.",
    },

    statusChange: "The status changed since you opened this. Refresh to see the latest version.",
    changedByColleague:
      "Someone else changed this while you had it open. You now see the latest version, so check it before you change it again.",
    sampleReadOnly: "Sample records can't be changed. Inspect a photo to save one of your own.",
    tooManyNotes: "This record has reached its limit of notes.",
    tooManyReports: "This record has reached its limit of reports.",
    tooManyChanges: "This record has reached its limit of changes.",
    emailTaken: "Another user already has this email. Use a different one.",
    wrongPassword: "The current password is not right.",
    lastAdmin: "This is the last admin. Make someone else an admin first.",
    ownAccount: "You can't delete your own account.",
  },

  notFound: {
    title: "Page not found",
    body: "This address doesn't exist. The page may have moved.",
    action: "Go to the start page",
  },

  crash: {
    title: "This page stopped working",
    body: "Reload it to continue. What you saved is safe.",
    action: "Reload the page",
  },

  /** The file of a page or of a part of it could not be fetched. */
  notLoaded: {
    title: "This page did not load",
    body: "The connection was lost, or the site was updated. What you saved is safe.",
    action: "Retry",
  },
};

export type UiCopy = typeof ui;
