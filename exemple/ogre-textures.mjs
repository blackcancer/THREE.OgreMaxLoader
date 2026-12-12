import { DataTexture, FileLoader, TextureLoader } from 'three';
import { TGALoader } from 'three/addons/loaders/TGALoader.js';
import { TIFFLoader } from 'three/addons/loaders/TIFFLoader.js';

/**
 * Optional browser transport for trusted TGA and TIFF exports alongside
 * ordinary web images. Use with the same manager as the scene loader.
 * Decodes the first TIFF image. The material owns sampler configuration.
 * @example
 * loader.textureLoader = new OgreTextureLoader(loader.manager);
 */
export class OgreTextureLoader extends TextureLoader {
  /**
   * Select the decoder by logical filename even for a temporary blob URL.
   * @param {string} url - Transport URL.
   * @param {Function} [onLoad] - Receives the original populated placeholder.
   * @param {Function} [onProgress] - FileLoader transfer callback.
   * @param {Function} [onError] - Transfer or decoding failure callback.
   * @param {string} [resource=url] - Original resource name including extension.
   * @returns {import('three').Texture} Mutable texture, returned before decoding.
   */
  load(url, onLoad, onProgress, onError, resource = url) {
    const extension = /\.(tga|tiff?)$/i.exec(resource.split(/[?#]/, 1)[0])?.[1];
    if (!extension) return super.load(url, onLoad, onProgress, onError);
    const decoder = extension.toLowerCase() === 'tga' ? new TGALoader(this.manager) : new TIFFLoader(this.manager);
    const texture = new DataTexture();
    texture.generateMipmaps = true;
    const file = new FileLoader(this.manager).setPath(this.path).setResponseType('arraybuffer')
      .setWithCredentials(this.withCredentials).setRequestHeader(this.requestHeader);
    file.load(url, buffer => {
      try {
        const { data, width, height } = decoder.parse(buffer);
        if (!Number.isSafeInteger(width) || !Number.isSafeInteger(height) || width < 1 || height < 1 ||
            !(data instanceof Uint8Array) || data.length !== width * height * 4) {
          throw new Error('Invalid RGBA image for ' + resource);
        }
        texture.image = { data, width, height };
        texture.needsUpdate = true;
      } catch (error) {
        this.manager.itemError(url);
        onError?.(error);
        return;
      }
      onLoad?.(texture);
    }, onProgress, onError);
    return texture;
  }
}
