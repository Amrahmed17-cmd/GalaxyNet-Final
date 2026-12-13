import tensorflow as tf

def configure_gpu():
    gpus = tf.config.list_physical_devices("GPU")

    for gpu in gpus:
        tf.config.experimental.set_memory_growth(gpu, True)

    if gpus:
        print(f"TensorFlow detected {len(gpus)} GPU(s):")
        for gpu in gpus:
            print(" -", gpu.name)
    else:
        print("No TensorFlow GPU detected. Training will use the CPU.")

configure_gpu()