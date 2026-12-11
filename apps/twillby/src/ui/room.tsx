import React, {useState} from 'react';
import {GridLayout, LiveKitRoom, ParticipantTile, RoomAudioRenderer, TrackToggle, useChat, useIsSpeaking, useParticipants, useTracks} from '@livekit/components-react';
import {Track, type Participant} from 'livekit-client';
import '@livekit/components-styles';

/** Lazy chunk: the media stack (~800 kB) only loads when someone actually joins a live session.
 *  Audio first: the first thing a person needs to know is whether the other side is here, and whether time is being billed. */
export default function Room({url, token, onDisconnected}: {url: string; token: string; onDisconnected: () => void}) {
  return <div data-lk-theme="default" className="room"><LiveKitRoom serverUrl={url} token={token} connect audio video={false} onDisconnected={onDisconnected}><Stage /></LiveKitRoom></div>;
}

const label = (p: Participant) => p.isLocal ? 'You' : p.name || 'The expert';

function Person({p}: {p: Participant}) {
  const speaking = useIsSpeaking(p);
  return <li className={'room-person' + (speaking ? ' speaking' : '')}><span className="face" aria-hidden="true">{label(p).slice(0, 1).toUpperCase()}</span>
    <span className="who"><b>{label(p)}</b><small>{speaking ? 'Speaking' : p.isMicrophoneEnabled ? 'Mic on' : 'Mic off'}</small></span></li>;
}

function Stage() {
  const people = useParticipants();
  const remote = people.filter(p => !p.isLocal);
  const tracks = useTracks([{source: Track.Source.Camera, withPlaceholder: false}, {source: Track.Source.ScreenShare, withPlaceholder: false}], {onlySubscribed: true});
  const [chat, setChat] = useState(false);
  return <>
    <RoomAudioRenderer />
    <p className={'room-status ' + (remote.length ? 'on' : 'wait')} role="status" aria-live="polite">
      {remote.length ? <><b>{label(remote[0])} is here.</b> Billing counts only while you are both connected.</> : <><b>Waiting for the expert to join.</b> Nothing is billed until they do.</>}</p>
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
