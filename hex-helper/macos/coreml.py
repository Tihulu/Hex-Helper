"""Apply to the verified whisper.cpp 1.9.5 source in a temporary build only."""
import sys
from pathlib import Path

src = Path(sys.argv[1]) / "src"
def replace(path, before, after):
    file = src / path
    text = file.read_text()
    if text.count(before) != 1:
        raise SystemExit(f"Unexpected whisper.cpp source in {file}")
    file.write_text(text.replace(before, after))

# macOS chooses between the ANE and CPU for each operation. Reserve the GPU
# for Metal decoding. Verify prediction and size before copying into GGML.
mm = "coreml/whisper-encoder.mm"
replace(mm, "config.computeUnits = MLComputeUnitsAll;",
        "config.computeUnits = MLComputeUnitsCPUAndNeuralEngine;")
for file in ("coreml/whisper-encoder.h", mm):
    replace(file, "void whisper_coreml_encode(", "int whisper_coreml_encode(")
    replace(file, "float * out)", "float * out, int64_t capacity)")
replace(mm, "MLMultiArray * inMultiArray =",
        """if (!ctx || !mel || !out || n_ctx <= 0 || n_mel <= 0 || capacity <= 0) return 0;
    MLMultiArray * inMultiArray =""")
replace(mm, "whisper_encoder_implOutput * outCoreML =",
        "if (!inMultiArray) return 0;\n        whisper_encoder_implOutput * outCoreML =")
# Core ML may pad a row. Respect the output's strides when writing the
# packed [audio context, hidden state] float buffer that GGML consumes.
replace(mm, "memcpy(out, outCoreML.output.dataPointer, outCoreML.output.count * sizeof(float));",
        """MLMultiArray *data = outCoreML.output;
        if (!data || !data.dataPointer || data.count != capacity ||
            data.shape.count != 3 || data.strides.count != 3 ||
            data.shape[0].integerValue != 1 || data.shape[1].integerValue != n_ctx / 2)
            return 0;
        const NSInteger rows = data.shape[1].integerValue;
        const NSInteger cols = data.shape[2].integerValue;
        const NSInteger rowStride = data.strides[1].integerValue;
        const NSInteger colStride = data.strides[2].integerValue;
        if (rowStride <= 0 || colStride <= 0 || rows <= 0 || cols <= 0 ||
            capacity / rows != cols || capacity % rows != 0) return 0;
        if (data.dataType == MLMultiArrayDataTypeFloat32 && colStride == 1) {
            const float *src = (const float *)data.dataPointer;
            for (NSInteger r = 0; r < rows; ++r)
                memcpy(out + r * cols, src + r * rowStride, cols * sizeof(float));
        } else if (data.dataType == MLMultiArrayDataTypeFloat32 ||
                   data.dataType == MLMultiArrayDataTypeFloat16) {
            const void *src = data.dataPointer;
            for (NSInteger r = 0; r < rows; ++r)
                for (NSInteger c = 0; c < cols; ++c) {
                    const NSInteger i = r * rowStride + c * colStride;
                    out[r * cols + c] = data.dataType == MLMultiArrayDataTypeFloat32
                        ? ((const float *)src)[i] : (float)((const __fp16 *)src)[i];
                }
        } else return 0;
        return 1;""")
call = "whisper_coreml_encode(wstate.ctx_coreml, mel->ne[0], mel->ne[1], (float *) mel->data, (float *) wstate.embd_enc->data"
replace("whisper.cpp", call + ");", "if (!" + call + """, ggml_nelements(wstate.embd_enc))) {
                    WHISPER_LOG_ERROR("hex_helper: Core ML prediction failed\\n");
                    return false;
                }
                WHISPER_LOG_INFO("hex_helper: Core ML encoder completed\\n");""")
