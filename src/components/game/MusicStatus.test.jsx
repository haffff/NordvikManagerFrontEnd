import { describe, it, expect, beforeEach } from 'vitest';
import { act, fireEvent, screen } from '@testing-library/react';
import { renderWithProviders } from '../../setupTests';
import MusicStatus from './MusicStatus';
import { nowPlaying } from '../../helpers/nowPlaying';
import { getVolume, setVolume } from '../../helpers/audioVolume';

describe('MusicStatus', () => {
  beforeEach(() => {
    localStorage.clear();
    nowPlaying.remove('p1');
  });

  it('shows only while music plays', () => {
    renderWithProviders(<MusicStatus />);
    expect(screen.queryByRole('group', { name: 'Music' })).not.toBeInTheDocument();
    act(() => nowPlaying.set('p1', ['Tavern song.mp3']));
    expect(screen.getByText('Tavern song')).toBeInTheDocument();
    act(() => nowPlaying.set('p1', ['Battle']));
    expect(screen.getByText('Battle')).toBeInTheDocument();
    act(() => nowPlaying.remove('p1'));
    expect(screen.queryByRole('group', { name: 'Music' })).not.toBeInTheDocument();
  });

  it('an older server sends no names', () => {
    nowPlaying.set('p1', undefined);
    renderWithProviders(<MusicStatus />);
    expect(screen.getByText('Music')).toBeInTheDocument();
  });

  it("changes this player's music volume, and follows Player Settings", () => {
    nowPlaying.set('p1', ['Battle']);
    renderWithProviders(<MusicStatus />);
    const slider = screen.getByRole('slider', { name: 'Your music volume' });
    fireEvent.change(slider, { target: { value: '40' } });
    fireEvent.pointerUp(slider);
    expect(getVolume('music')).toBe(0.4);
    act(() => setVolume('music', 0.7));
    expect(slider).toHaveValue('70');
  });

  it('mutes, and unmutes to the volume before', () => {
    setVolume('music', 0.6);
    nowPlaying.set('p1', ['Battle']);
    renderWithProviders(<MusicStatus />);
    fireEvent.click(screen.getByRole('button', { name: 'Mute music' }));
    expect(getVolume('music')).toBe(0);
    fireEvent.click(screen.getByRole('button', { name: 'Unmute music' }));
    expect(getVolume('music')).toBe(0.6);
  });
});
