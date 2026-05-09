/**
 * RetroAudio - A self-contained 8-bit sound synthesizer using Web Audio API.
 * No external files are required, ensuring instant loading and offline capability.
 */
class RetroAudio {
    constructor() {
        this.ctx = null;
        this.masterVolume = null;
        this.bgmVolume = null;
        this.sfxVolume = null;
        
        // Volumn settings (0.0 to 1.0)
        this.globalVol = 0.5;
        this.bgmVolSetting = 0.4;
        this.sfxVolSetting = 0.6;
        
        this.isMuted = false;
        this.bgmPlaying = false;
        this.bgmInterval = null;
        this.currentBgmStep = 0;
        this.tempo = 120; // BPM
        
        // Classic retro Mario-like melody notes (Frequency in Hz)
        // 0 represents rest
        this.bgmMelody = [
            659, 659, 0, 659, 0, 523, 659, 0, // E5, E5, Rest, E5, Rest, C5, E5, Rest
            784, 0, 0, 0, 392, 0, 0, 0,       // G5, Rest, Rest, Rest, G4
            523, 0, 0, 392, 0, 0, 330, 0,       // C5, Rest, Rest, G4, Rest, Rest, E4
            440, 0, 494, 0, 466, 440, 0, 0,   // A4, Rest, B4, Rest, Bb4, A4
            392, 659, 784, 880, 0, 698, 784, 0, // G4, E5, G5, A5, Rest, F5, G5
            659, 0, 523, 587, 494, 0, 0, 0      // E5, Rest, C5, D5, B4
        ];
        
        // Triangle wave bassline to accompany the melody
        this.bgmBass = [
            131, 0, 131, 0, 131, 0, 131, 0, // C3
            196, 0, 196, 0, 196, 0, 196, 0, // G3
            131, 0, 131, 0, 131, 0, 131, 0, // C3
            175, 0, 175, 0, 175, 175, 196, 0, // F3, G3
            131, 131, 196, 0, 131, 0, 196, 0,
            131, 0, 131, 147, 196, 196, 131, 0
        ];
    }

    /**
     * Lazy initialization of the AudioContext upon user interaction.
     */
    init() {
        if (this.ctx) return;
        
        try {
            const AudioContextClass = window.AudioContext || window.webkitAudioContext;
            this.ctx = new AudioContextClass();
            
            // Set up master gain nodes for independent controls
            this.masterVolume = this.ctx.createGain();
            this.masterVolume.gain.setValueAtTime(this.isMuted ? 0 : this.globalVol, this.ctx.currentTime);
            this.masterVolume.connect(this.ctx.destination);
            
            this.bgmVolume = this.ctx.createGain();
            this.bgmVolume.gain.setValueAtTime(this.bgmVolSetting, this.ctx.currentTime);
            this.bgmVolume.connect(this.masterVolume);
            
            this.sfxVolume = this.ctx.createGain();
            this.sfxVolume.gain.setValueAtTime(this.sfxVolSetting, this.ctx.currentTime);
            this.sfxVolume.connect(this.masterVolume);
            
            console.log("RetroAudio initialized successfully.");
        } catch (e) {
            console.error("Failed to initialize Web Audio API:", e);
        }
    }

    /**
     * Plays a single synthesizer tone.
     * @param {number} freq Frequency in Hz
     * @param {string} type Oscillator type ('square', 'triangle', 'sawtooth', 'sine')
     * @param {number} duration Duration in seconds
     * @param {number} attack Attack time
     * @param {number} decay Decay time
     * @param {GainNode} destination Output node (sfxVolume or bgmVolume)
     */
    playTone(freq, type, duration, attack = 0.01, decay = 0.1, destination = this.sfxVolume) {
        if (!this.ctx) this.init();
        if (!this.ctx || this.ctx.state === 'suspended') return null;

        const osc = this.ctx.createOscillator();
        const gainNode = this.ctx.createGain();

        osc.type = type;
        osc.frequency.setValueAtTime(freq, this.ctx.currentTime);

        // Volume Envelope (ADSR simple model)
        gainNode.gain.setValueAtTime(0, this.ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(1.0, this.ctx.currentTime + attack);
        gainNode.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + duration);

        osc.connect(gainNode);
        gainNode.connect(destination);

        osc.start(this.ctx.currentTime);
        osc.stop(this.ctx.currentTime + duration);
        
        return { osc, gainNode };
    }

    /**
     * Jump Sound Effect - Fast pitch slide upwards
     */
    playJump() {
        if (!this.ctx) this.init();
        if (!this.ctx || this.ctx.state === 'suspended') return;

        const osc = this.ctx.createOscillator();
        const gainNode = this.ctx.createGain();

        osc.type = 'triangle'; // Smooth jump sound
        osc.frequency.setValueAtTime(160, this.ctx.currentTime);
        osc.frequency.exponentialRampToValueAtTime(650, this.ctx.currentTime + 0.16);

        gainNode.gain.setValueAtTime(0.4, this.ctx.currentTime);
        gainNode.gain.linearRampToValueAtTime(0.4, this.ctx.currentTime + 0.05);
        gainNode.gain.exponentialRampToValueAtTime(0.001, this.ctx.currentTime + 0.16);

        osc.connect(gainNode);
        gainNode.connect(this.sfxVolume);

        osc.start(this.ctx.currentTime);
        osc.stop(this.ctx.currentTime + 0.16);
    }

    /**
     * Coin Sound Effect - Fast double high-pitch tone
     */
    playCoin() {
        if (!this.ctx) this.init();
        if (!this.ctx || this.ctx.state === 'suspended') return;

        const now = this.ctx.currentTime;
        
        // Tone 1: B5 (988 Hz)
        const osc1 = this.ctx.createOscillator();
        const gain1 = this.ctx.createGain();
        osc1.type = 'square';
        osc1.frequency.setValueAtTime(988, now);
        gain1.gain.setValueAtTime(0.25, now);
        gain1.gain.exponentialRampToValueAtTime(0.001, now + 0.08);
        osc1.connect(gain1);
        gain1.connect(this.sfxVolume);
        osc1.start(now);
        osc1.stop(now + 0.08);

        // Tone 2: E6 (1318 Hz) scheduled slightly later
        const osc2 = this.ctx.createOscillator();
        const gain2 = this.ctx.createGain();
        osc2.type = 'square';
        osc2.frequency.setValueAtTime(1318, now + 0.08);
        gain2.gain.setValueAtTime(0.25, now + 0.08);
        gain2.gain.exponentialRampToValueAtTime(0.001, now + 0.28);
        osc2.connect(gain2);
        gain2.connect(this.sfxVolume);
        osc2.start(now + 0.08);
        osc2.stop(now + 0.28);
    }

    /**
     * Death Sound Effect - Classic dramatic comical slides down
     */
    playDeath() {
        if (!this.ctx) this.init();
        if (!this.ctx || this.ctx.state === 'suspended') return;
        
        // Stop BGM during death to emphasize the tragedy
        const wasBgmPlaying = this.bgmPlaying;
        this.stopBgm();

        const now = this.ctx.currentTime;
        
        // Play 4 sad descending notes
        const notes = [392, 349, 311, 246]; // G4, F4, Eb4, B3
        const duration = 0.18;
        
        notes.forEach((freq, index) => {
            const time = now + index * (duration + 0.02);
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.type = 'sawtooth';
            osc.frequency.setValueAtTime(freq, time);
            osc.frequency.linearRampToValueAtTime(freq - 40, time + duration); // Pitch slide down slightly
            
            gain.gain.setValueAtTime(0.25, time);
            gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
            
            osc.connect(gain);
            gain.connect(this.sfxVolume);
            
            osc.start(time);
            osc.stop(time + duration);
        });

        // Slow death dramatic siren at the end
        const finalTime = now + notes.length * (duration + 0.02);
        const oscFinal = this.ctx.createOscillator();
        const gainFinal = this.ctx.createGain();
        
        oscFinal.type = 'sawtooth';
        oscFinal.frequency.setValueAtTime(196, finalTime);
        oscFinal.frequency.exponentialRampToValueAtTime(80, finalTime + 0.7);
        
        gainFinal.gain.setValueAtTime(0.3, finalTime);
        gainFinal.gain.exponentialRampToValueAtTime(0.001, finalTime + 0.8);
        
        oscFinal.connect(gainFinal);
        gainFinal.connect(this.sfxVolume);
        
        oscFinal.start(finalTime);
        oscFinal.stop(finalTime + 0.8);

        // Resume background music after death sequence (approx. 1.8 seconds)
        if (wasBgmPlaying) {
            setTimeout(() => {
                // Check if still dead or if game restarted BGM
                if (!this.bgmPlaying) this.startBgm();
            }, 1800);
        }
    }

    /**
     * Trap Triggered Sound Effect - Sharp dissonant alarm warning
     */
    playTrap() {
        if (!this.ctx) this.init();
        if (!this.ctx || this.ctx.state === 'suspended') return;

        const now = this.ctx.currentTime;
        
        // Two highly dissonant square-wave frequencies at the same time
        const osc1 = this.ctx.createOscillator();
        const osc2 = this.ctx.createOscillator();
        const gain = this.ctx.createGain();

        osc1.type = 'sawtooth';
        osc1.frequency.setValueAtTime(880, now);
        osc1.frequency.linearRampToValueAtTime(220, now + 0.35);

        osc2.type = 'square';
        osc2.frequency.setValueAtTime(850, now);
        osc2.frequency.linearRampToValueAtTime(210, now + 0.35);

        gain.gain.setValueAtTime(0.3, now);
        gain.gain.exponentialRampToValueAtTime(0.001, now + 0.35);

        osc1.connect(gain);
        osc2.connect(gain);
        gain.connect(this.sfxVolume);

        osc1.start(now);
        osc2.start(now);
        osc1.stop(now + 0.35);
        osc2.stop(now + 0.35);
    }

    /**
     * Stage Clear Sound Effect - Triumphant happy arpeggio
     */
    playClear() {
        if (!this.ctx) this.init();
        if (!this.ctx || this.ctx.state === 'suspended') return;
        
        this.stopBgm();
        const now = this.ctx.currentTime;
        
        // G4 -> C5 -> E5 -> G5 -> C6 -> E6 -> G6 -> C7!
        const arpeggio = [392, 523, 659, 784, 1047, 1318, 1568, 2093];
        const duration = 0.12;
        
        arpeggio.forEach((freq, index) => {
            const time = now + index * 0.1;
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.type = 'square';
            osc.frequency.setValueAtTime(freq, time);
            
            gain.gain.setValueAtTime(0.2, time);
            gain.gain.exponentialRampToValueAtTime(0.001, time + duration);
            
            osc.connect(gain);
            gain.connect(this.sfxVolume);
            
            osc.start(time);
            osc.stop(time + duration);
        });
        
        // Final long triumphant chord
        const chordTime = now + arpeggio.length * 0.1;
        const chordFreqs = [523, 659, 784, 1047]; // C Major Chord
        chordFreqs.forEach(freq => {
            const osc = this.ctx.createOscillator();
            const gain = this.ctx.createGain();
            
            osc.type = 'triangle';
            osc.frequency.setValueAtTime(freq, chordTime);
            
            gain.gain.setValueAtTime(0.15, chordTime);
            gain.gain.linearRampToValueAtTime(0.15, chordTime + 0.6);
            gain.gain.exponentialRampToValueAtTime(0.001, chordTime + 1.2);
            
            osc.connect(gain);
            gain.connect(this.sfxVolume);
            
            osc.start(chordTime);
            osc.stop(chordTime + 1.2);
        });
    }

    /**
     * Starts playing loopable BGM sequencer.
     */
    startBgm() {
        if (!this.ctx) this.init();
        if (!this.ctx) return;
        
        if (this.ctx.state === 'suspended') {
            this.ctx.resume();
        }

        if (this.bgmPlaying) return;
        this.bgmPlaying = true;
        
        const stepDuration = 60 / this.tempo / 2; // 8th notes
        this.currentBgmStep = 0;
        
        const scheduleNextNote = () => {
            if (!this.bgmPlaying) return;
            
            const now = this.ctx.currentTime;
            
            // 1. Play melody (Square wave)
            const melodyFreq = this.bgmMelody[this.currentBgmStep];
            if (melodyFreq > 0) {
                const osc = this.ctx.createOscillator();
                const gain = this.ctx.createGain();
                
                osc.type = 'square';
                // Mario synth is often a narrow pulse width, so let's use a subtle trick or standard square wave
                osc.frequency.setValueAtTime(melodyFreq, now);
                
                gain.gain.setValueAtTime(0.12, now);
                gain.gain.exponentialRampToValueAtTime(0.001, now + stepDuration * 0.9);
                
                osc.connect(gain);
                gain.connect(this.bgmVolume);
                
                osc.start(now);
                osc.stop(now + stepDuration * 0.9);
            }
            
            // 2. Play bass accompaniment (Triangle wave)
            const bassFreq = this.bgmBass[this.currentBgmStep];
            if (bassFreq > 0) {
                const oscBass = this.ctx.createOscillator();
                const gainBass = this.ctx.createGain();
                
                oscBass.type = 'triangle';
                oscBass.frequency.setValueAtTime(bassFreq, now);
                
                gainBass.gain.setValueAtTime(0.15, now);
                gainBass.gain.exponentialRampToValueAtTime(0.001, now + stepDuration * 0.95);
                
                oscBass.connect(gainBass);
                gainBass.connect(this.bgmVolume);
                
                oscBass.start(now);
                oscBass.stop(now + stepDuration * 0.95);
            }
            
            // Advance sequencer step
            this.currentBgmStep = (this.currentBgmStep + 1) % this.bgmMelody.length;
            
            // Schedule the next step in stepDuration * 1000 ms
            this.bgmInterval = setTimeout(scheduleNextNote, stepDuration * 1000);
        };
        
        scheduleNextNote();
    }

    /**
     * Stops BGM playing.
     */
    stopBgm() {
        this.bgmPlaying = false;
        if (this.bgmInterval) {
            clearTimeout(this.bgmInterval);
            this.bgmInterval = null;
        }
    }

    /**
     * Toggles BGM play state.
     */
    toggleBgm() {
        if (this.bgmPlaying) {
            this.stopBgm();
        } else {
            this.startBgm();
        }
        return this.bgmPlaying;
    }

    /**
     * Mute toggling
     */
    toggleMute() {
        if (!this.ctx) this.init();
        if (!this.ctx) return false;
        
        this.isMuted = !this.isMuted;
        this.masterVolume.gain.setValueAtTime(this.isMuted ? 0 : this.globalVol, this.ctx.currentTime);
        return this.isMuted;
    }

    /**
     * Sets master volume percentage (0 - 100)
     */
    setVolume(percentage) {
        if (!this.ctx) this.init();
        if (!this.ctx) return;
        
        this.globalVol = Math.max(0, Math.min(100, percentage)) / 100;
        if (!this.isMuted) {
            this.masterVolume.gain.setValueAtTime(this.globalVol, this.ctx.currentTime);
        }
    }
}

// Export sound class instance
window.gameAudio = new RetroAudio();
