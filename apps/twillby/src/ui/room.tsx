import React, {useState} from 'react';
import {GridLayout, LiveKitRoom, ParticipantTile, RoomAudioRenderer, TrackToggle, useChat, useIsSpeaking, useParticipants, useTracks} from '@livekit/components-react';
import {Track, type Participant} from 'livekit-client';
import '@livekit/components-styles';

/** Lazy chunk: the media stack (~800 kB) only loads when someone actually joins a live session.
 *  Audio first: the first thing a person needs to know is whether the other side is here, and whether time is being billed. */
export default function Room({url, token, onDisconnected, host = false}: {url: string; token: string; onDisconnected: () => void; host?: boolean}) {
  return <div data-lk-theme="default" className="room"><LiveKitRoom serverUrl={url} token={token} connect audio video={false} onDisconnected={onDisconnected}><Stage host={host} /></LiveKitRoom></div>;
}

const label = (p: Participant) => p.isLocal ? 'You' : p.name || 'The expert';

function Person({p}: {p: Participant}) {
  const speaking = useIsSpeaking(p);
  return <li className={'room-person' + (speaking ? ' speaking' : '')}><span className="face" aria-hidden="true">{label(p).slice(0, 1).toUpperCase()}</span>
    <span className="who"><b>{label(p)}</b><small>{speaking ? 'Speaking' : p.isMicrophoneEnabled ? 'Mic on' : 'Mic off'}</small></span></li>;
}

// Billing counts only while the expert has a mic, camera or screen share on (the provider checks the same thing).
const live = (p?: Participant) => !!p && (p.isMicrophoneEnabled || p.isCameraEnabled || p.isScreenShareEnabled);

function Stage({host}: {host: boolean}) {
  const people = useParticipants();
  const remote = people.filter(p => !p.isLocal);
  const expert = host ? people.find(p => p.isLocal) : remote[0];
  const silent = remote.length > 0 && !live(expert);
  const tracks = useTracks([{source: Track.Source.Camera, withPlaceholder: false}, {source: Track.Source.ScreenShare, withPlaceholder: false}], {onlySubscribed: true});
  const [chat, setChat] = useState(false);
  return <>
    <RoomAudioRenderer />
    <p className={'room-status ' + (remote.length && !silent ? 'on' : 'wait')} role="status" aria-live="polite">
      {!remote.length ? <><b>Waiting for the {host ? 'customer' : 'expert'} to join.</b> Nothing is {host ? 'paid' : 'charged'} until they do.</>
        : silent ? (host ? <><b>You are not being paid yet.</b> Turn on your mic or camera. You are paid only while the customer can hear or see you.</> : <><b>{label(remote[0])} is here, but their mic is off.</b> Nothing is charged until they turn it on.</>)
        : <><b>{label(remote[0])} is here.</b> {host ? 'You are being paid' : 'Time is charged'} by the half-minute.</>}</p>
    {tracks.length > 0 ? <div className="room-video"><GridLayout tracks={tracks}><ParticipantTile /></GridLayout></div> : null}
    <ul className="room-people" aria-label="In this session">{people.map(p => <Person key={p.identity} p={p} />)}</ul>
    <div className="room-bar" role="group" aria-label="Session controls">
      <TrackToggle source={Track.Source.Microphone} showIcon>Mic</TrackToggle>
      <TrackToggle source={Track.Source.Camera} showIcon>Camera</TrackToggle>
      <TrackToggle source={Track.Source.ScreenShare} showIcon>Share screen</TrackToggle>
      <button type="button" className="lk-button" aria-pressed={chat} onClick={() => setChat(c => !c)}>Chat</button>
    </div>
    {chat && <Chat />}
  </>;
}

function Chat() {
  const {chatMessages, send, isSending} = useChat();
  const [text, setText] = useState('');
  return <div className="room-chat" aria-label="Chat">
    <ul aria-live="polite">{chatMessages.length === 0 ? <li className="muted">Messages in this session appear here.</li> : chatMessages.map((m, i) => <li key={i}><b>{m.from?.isLocal ? 'You' : m.from?.name || 'The expert'}</b> {m.message}</li>)}</ul>
    <form onSubmit={e => { e.preventDefault(); const t = text.trim(); if (t) { setText(''); void send(t); } }}>
      <input value={text} onChange={e => setText(e.target.value)} placeholder="Type a message" aria-label="Message" maxLength={500} /><button type="submit" className="lk-button" disabled={isSending || !text.trim()}>Send</button></form>
  </div>;
}
