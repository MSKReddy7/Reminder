import { Cloud as CloudIcon } from "lucide-react-native";
import { push } from "./background";
import React, { useState } from "react";
import { Alert } from "react-native";
import { Section, T, Row, Field, Button, useColors } from "./ui";
import { connect, sync, disconnect, cloud, request } from "./store";
export default function Cloud() {
  const [url, set] = useState(""),
    [secret, key] = useState(""),
    [linked, link] = useState(!!cloud()),
    c = useColors();
  async function run(fn: () => Promise<unknown>) {
    try {
      await fn();
      key("");
      Alert.alert("Server updated");
    } catch {
      Alert.alert(
        "Could not sync",
        "Check the HTTPS server, credentials and network.",
      );
    } finally {
      link(!!cloud());
    }
  }
  return (
    <Section
      title="Server verification"
      icon={CloudIcon}
      subtitle="Optional connection settings"
    >
      <T color={c.dim}>
        Shares public GitHub, Codeforces and Codewars goals and your schedule
        with your server. Pull merges evidence and adds new public accounts.
        Push uses Expo delivery via FCM or APNs. Disable push before
        disconnecting. Local removals do not delete remote copies.
      </T>
      {linked ? (
        <Row>
          <Button label="Publish goals" on={() => run(() => sync(true))} />
          <Button label="Pull" on={() => run(() => sync(false))} />
          <Button label="Enable push" on={() => run(() => push(true))} />
          <Button label="Disable push" on={() => run(() => push(false))} />
          <Button label="Disconnect" on={() => run(() => disconnect())} />
          <Button
            label="Pair device"
            on={() =>
              request("/devices", "POST")
                .then((x) =>
                  Alert.alert("Private device token · keep secret", x.token),
                )
                .catch(() => Alert.alert("Pairing failed"))
            }
          />
          <Button
            danger
            label="Delete server data"
            on={() =>
              Alert.alert(
                "Permanently erase the server account on all devices?",
                undefined,
                [
                  { text: "Cancel" },
                  {
                    text: "Erase",
                    onPress: () =>
                      run(async () => {
                        await request("/me", "DELETE");
                        await disconnect();
                      }),
                  },
                ],
              )
            }
          />
        </Row>
      ) : (
        <>
          <Field label="Your server · https://host" value={url} set={set} />
          <Field
            secure
            label="Invite or device token"
            value={secret}
            set={key}
          />
          <Row>
            <Button
              label="Register"
              on={() => run(() => connect(url, secret, true))}
            />
            <Button
              label="Link device"
              on={() => run(() => connect(url, secret, false))}
            />
          </Row>
        </>
      )}
    </Section>
  );
}
