import { useState } from 'react';
import { Alert } from 'react-native';
import { useCircle } from '../context/SessionContext';
import { shareLocation } from './api';
import { friendlyError } from './errors';
import { getCurrentLocation } from './location';

/** Manual location sharing: asks first, then posts the location once to the family feed. */
export function useShareLocation() {
  const { circle, me } = useCircle();
  const [sharing, setSharing] = useState(false);

  function share() {
    Alert.alert(
      'Share your location?',
      'Your family will see where you are right now. Your location is not tracked after this.',
      [
        { text: 'Cancel', style: 'cancel' },
        {
          text: 'Share',
          onPress: async () => {
            setSharing(true);
            try {
              const loc = await getCurrentLocation();
              if (!loc) {
                Alert.alert('Location unavailable', 'Please allow location access in your phone settings and try again.');
                return;
              }
              await shareLocation(circle.id, me, loc);
              Alert.alert('Location shared', 'Your family can see it in Updates.');
            } catch (e) {
              Alert.alert('Could not share location', friendlyError(e));
            } finally {
              setSharing(false);
            }
          },
        },
      ],
    );
  }

  return { share, sharing };
}
