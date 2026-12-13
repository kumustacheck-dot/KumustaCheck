import { Body, Card, Heading, Screen } from '../../components/ui';

/**
 * Plain-language privacy summary. This is a starting point for the in-app
 * notice and must be reviewed against the Data Privacy Act of 2012 (RA 10173)
 * and the full privacy policy before release.
 */
export default function Privacy() {
  return (
    <Screen>
      <Card>
        <Heading>You control what you share</Heading>
        <Body>
          Your location is only shared with your family circle, and only when you choose: when you tap "Share
          location", send an SOS, approve a request, turn on live location (it turns itself off), start a Safe
          Arrival trip, or during location schedules you set. Your phone shows a notification whenever location runs
          in the background.
        </Body>
      </Card>
      <Card>
        <Heading>What we keep</Heading>
        <Body>• Your name, mobile number (so family can call you) and email</Body>
        <Body>• Your check-in time and the times you checked in</Body>
        <Body>• Updates, routines and SOS alerts you share with your circle</Body>
        <Body>• Locations you choose to share</Body>
        <Body>• Photos, voice messages, comments and calendar events you share</Body>
        <Body>• Places you save and Safe Arrival trips</Body>
        <Body>• On Family Premium: the text of SMS alerts sent to you, and help messages you send us</Body>
      </Card>
      <Card>
        <Heading>Why we keep it</Heading>
        <Body>
          Only to let your family know you're okay, to alert them when a check-in is missed or you send an SOS, and
          to show the updates you share. We don't sell your data.
        </Body>
      </Card>
      <Card>
        <Heading>Not an emergency service</Heading>
        <Body>
          KumustaCheck is a family notification tool. A missed check-in doesn't always mean something is wrong, and
          the app can't replace calling 911 in an emergency.
        </Body>
      </Card>
      <Body muted>
        Your data is handled in line with the Data Privacy Act of 2012 (Republic Act No. 10173). To leave your circle,
        go to More → Family circle.
      </Body>
    </Screen>
  );
}
