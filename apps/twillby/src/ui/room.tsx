import React from 'react';
import {LiveKitRoom, VideoConference} from '@livekit/components-react';
import '@livekit/components-styles';

/** Lazy chunk: the media stack (~800 kB) only loads when someone actually joins a live session. */
export default function Room({url, token, onDisconnected}: {url: string; token: string; onDisconnected: () => void}) {
  return <div data-lk-theme="default" style={{height: '100%', minHeight: 320}}><LiveKitRoom serverUrl={url} token={token} connect audio video={false} onDisconnected={onDisconnected}><VideoConference /></LiveKitRoom></div>;
}
