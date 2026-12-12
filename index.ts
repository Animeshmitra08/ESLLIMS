// Push notification handlers for when the app is in the background or closed
// have to be registered before the app loads.
import "./src/services/backgroundNotifications";
// The background check for new samples has to be defined before the app loads too.
import "./src/services/sampleAlertTask";

// Must be imported last.
import "expo-router/entry";
