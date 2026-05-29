import { CommonModule } from '@angular/common';
import { Component, signal,ElementRef, OnInit, OnDestroy, ViewChild, NgZone } from '@angular/core';
import { RouterOutlet } from '@angular/router';


@Component({
  selector: 'app-root',
  imports: [RouterOutlet, CommonModule],
  templateUrl: './app.html',
  styleUrl: './app.scss'
})
export class App implements OnInit, OnDestroy {

  @ViewChild('videoElement', { static: true }) videoElement!: ElementRef<HTMLVideoElement>;

  // Variables de estado
  estaGrabando = false;
  intensidadGrito = 0; // Porcentaje de 0 a 100
  maxIntensidadGrito = 0;
  videoUrl: string | null = null;

  // Variables para Media y Audio
  private stream!: MediaStream;
  private mediaRecorder!: MediaRecorder;
  private chunksGrabados: Blob[] = [];

  // Variables para Web Audio API (Medir intensidad)
  private audioContext!: AudioContext;
  private analyser!: AnalyserNode;
  private animacionFrameId: number = 0;

  constructor(private ngZone: NgZone) {}

  ngOnInit(): void {
    this.iniciarCamaraYMicrofono();
  }

  ngOnDestroy(): void {
    this.detenerTodo();
  }

  // 1. Inicializar dispositivos
  async iniciarCamaraYMicrofono() {
    try {
      this.stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      this.videoElement.nativeElement.srcObject = this.stream;

      this.configurarAnalizadorDeAudio(this.stream);
    } catch (error) {
      console.error('Error al acceder a la cámara/micrófono:', error);
      alert('Necesitamos acceso a tu cámara y micrófono para el Golómetro.');
    }
  }

  // 2. Configurar la medición de decibeles/intensidad
  configurarAnalizadorDeAudio(stream: MediaStream) {
    this.audioContext = new (window.AudioContext || (window as any).webkitAudioContext)();
    this.analyser = this.audioContext.createAnalyser();

    const source = this.audioContext.createMediaStreamSource(stream);
    source.connect(this.analyser);

    this.analyser.fftSize = 256;
    const bufferLength = this.analyser.frequencyBinCount;
    const dataArray = new Uint8Array(bufferLength);

    const medirIntensidad = () => {
      this.analyser.getByteFrequencyData(dataArray);

      // Calcular el promedio de volumen
      let suma = 0;
      for (let i = 0; i < bufferLength; i++) {
        suma += dataArray[i];
      }
      const promedio = suma / bufferLength;

      // Convertir el promedio (0-255) a un porcentaje (0-100)
      this.ngZone.run(() => {
        const intensidadActual = Math.min(100, Math.round((promedio / 255) * 100 * 1.5));
        this.intensidadGrito = intensidadActual;

        // <--- NUEVA LÓGICA: Evaluamos el pico máximo SOLO si estamos grabando
        if (this.estaGrabando && intensidadActual > this.maxIntensidadGrito) {
          this.maxIntensidadGrito = intensidadActual;
        }
      });

      this.animacionFrameId = requestAnimationFrame(medirIntensidad);
    };

    medirIntensidad();
  }

  // 3. Control de Grabación
  iniciarGrabacion() {
    if (!this.stream) return;

    this.estaGrabando = true;
    this.chunksGrabados = [];
    this.videoUrl = null;
    this.maxIntensidadGrito = 0;

    this.mediaRecorder = new MediaRecorder(this.stream);

    this.mediaRecorder.ondataavailable = (event) => {
      if (event.data.size > 0) {
        this.chunksGrabados.push(event.data);
      }
    };

    this.mediaRecorder.onstop = () => {
      // Crear un archivo temporal en el navegador (Blob)
      const blob = new Blob(this.chunksGrabados, { type: 'video/webm' });
      this.videoUrl = URL.createObjectURL(blob);
      // Aquí en el futuro, podrás enviar este 'blob' a tu backend en Laravel
      console.log('¡Grito finalizado! Puntaje máximo alcanzado:', this.maxIntensidadGrito);
    };

    this.mediaRecorder.start();
  }

  detenerGrabacion() {
    if (this.estaGrabando && this.mediaRecorder.state !== 'inactive') {
      this.estaGrabando = false;
      this.mediaRecorder.stop();
    }
  }

  detenerGrabacionSiGraba() {
    if (this.estaGrabando) {
      this.detenerGrabacion();
    }
  }

  // 4. Limpieza
  detenerTodo() {
    if (this.stream) {
      this.stream.getTracks().forEach(track => track.stop());
    }
    if (this.audioContext) {
      this.audioContext.close();
    }
    cancelAnimationFrame(this.animacionFrameId);
  }

}
