// SPDX-License-Identifier: AGPL-3.0-only
#pragma once
#include <cstdint>
#include <cstring>
#include <vector>

namespace hex_audio {
constexpr unsigned sample_rate = 16000;

// WASAPI converts to 16-bit PCM at 16 kHz. A few endpoints only accept stereo.
// Do not dereference the device buffer for AUDCLNT_BUFFERFLAGS_SILENT.
inline void mono(std::vector<int16_t>& output, const unsigned char* input,
                 unsigned frames, unsigned channels) {
    const auto offset = output.size();
    output.resize(offset + frames, 0);
    if (!input || !frames) return;
    if (channels == 1) {
        std::memcpy(output.data() + offset, input, frames * sizeof(int16_t));
        return;
    }
    for (unsigned i = 0; i < frames; ++i) {
        int16_t pair[2];
        std::memcpy(pair, input + i * sizeof(pair), sizeof(pair));
        output[offset + i] = static_cast<int16_t>((int(pair[0]) + int(pair[1])) / 2);
    }
}

// With no active playback, loopback can stop producing packets entirely.
// Feed silence to the reader to keep mixed microphone audio and timestamps
// advancing. Leave a short margin for normal packet and scheduler jitter.
// Rebase after suspend instead of queuing hours of silence.
inline unsigned silence_due(int64_t elapsed_ms, int64_t& sent) {
    const auto target = (elapsed_ms - 80) * (sample_rate / 1000);
    if (target <= sent) return 0;
    const auto gap = target - sent;
    sent = target;
    return gap > 2 * sample_rate ? 0u : static_cast<unsigned>(gap);
}

inline bool self_test() {
    std::vector<int16_t> pcm;
    const int16_t pairs[] = {32767, 32767, -32768, -32768, -1234, 1234};
    const auto bytes = reinterpret_cast<const unsigned char*>(pairs);
    mono(pcm, bytes, 3, 2);
    mono(pcm, nullptr, 2, 1);
    mono(pcm, bytes, 2, 1);
    if (pcm != std::vector<int16_t>{32767, -32768, 0, 0, 0, 32767, 32767}) return false;
    int64_t sent = 0;
    if (silence_due(80, sent) || silence_due(280, sent) != 3200) return false;
    sent += 1600;
    if (silence_due(380, sent) || silence_due(390, sent) != 160) return false;
    return !silence_due(60000, sent) && silence_due(60010, sent) == 160;
}
}  // namespace hex_audio
