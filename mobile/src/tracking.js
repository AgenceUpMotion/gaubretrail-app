import * as Location from 'expo-location';
import * as TaskManager from 'expo-task-manager';
import * as SecureStore from 'expo-secure-store';
import { PermissionsAndroid, Platform } from 'react-native';
import { forgetCopy } from './cache.js';
import { createTracker } from './tracker.js';

// Registration must happen at module load, including on a background wake-up.
export const { connect, disconnect, reconcile, readSession, startSharing, shareOnce, stopSharing, locate, sharedPoint } =
  createTracker({ Location, TaskManager, SecureStore, PermissionsAndroid, Platform, forgetCopy });
