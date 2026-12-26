import java.io.IOException;
import java.io.InputStream;
import java.io.OutputStream;
import java.nio.ByteBuffer;
import java.nio.ByteOrder;
import java.nio.charset.StandardCharsets;
import java.nio.file.Files;
import java.nio.file.Path;
import java.nio.file.StandardCopyOption;
import java.util.zip.CRC32;
import java.util.zip.ZipEntry;
import java.util.zip.ZipFile;
import java.util.zip.ZipOutputStream;

import org.herac.tuxguitar.io.base.TGSongReader;
import org.herac.tuxguitar.io.base.TGSongReaderHandle;
import org.herac.tuxguitar.io.base.TGSongWriter;
import org.herac.tuxguitar.io.base.TGSongWriterHandle;
import org.herac.tuxguitar.io.gtp.GP3OutputStream;
import org.herac.tuxguitar.io.gtp.GP4OutputStream;
import org.herac.tuxguitar.io.gtp.GP5OutputStream;
import org.herac.tuxguitar.io.gtp.GTPSettings;
import org.herac.tuxguitar.io.musicxml.MusicXMLSongWriter;
import org.herac.tuxguitar.song.factory.TGFactory;
import org.herac.tuxguitar.song.models.TGSong;

class DeriveImportFixtures {
    private static final Path DIR = Path.of(".generated", "fixtures");
    private static final String STUDY = "ornament-study";

    public static void main(String[] args) throws Exception {
        Path gp = DIR.resolve(STUDY + ".gp");
        TGSong song = read(new org.herac.tuxguitar.io.gpx.v7.GPXInputStream(), gp);
        GTPSettings settings = new GTPSettings();
        write(new GP3OutputStream(settings), song, ".gp3");
        write(new GP4OutputStream(settings), song, ".gp4");
        write(new GP5OutputStream(settings), song, ".gp5");

        Path gpx = DIR.resolve(STUDY + ".gpx");
        try (ZipFile archive = new ZipFile(gp.toFile());
             InputStream gpif = archive.getInputStream(archive.getEntry("Content/score.gpif"))) {
            writeGpx(gpx, gpif.readAllBytes());
        }
        TGSong legacy = read(new org.herac.tuxguitar.io.gpx.v6.GPXInputStream(), gpx);
        if (legacy.countTracks() != song.countTracks() ||
            legacy.countMeasureHeaders() != song.countMeasureHeaders()) {
            throw new IOException("TuxGuitar's GP6 reader did not recover the study structure");
        }

        write(new MusicXMLSongWriter(), song, ".musicxml");
        Path musicXml = DIR.resolve(STUDY + ".musicxml");
        Files.copy(musicXml, DIR.resolve(STUDY + ".xml"), StandardCopyOption.REPLACE_EXISTING);
        writeMxl(musicXml);
        // Strip the tab assignments from this known export while keeping the written pitches.
        String pitchOnly = Files.readString(musicXml).replaceAll("(?s)<technical>.*?</technical>", "");
        Files.writeString(DIR.resolve("pitch-only.musicxml"), pitchOnly);
    }

    private static TGSong read(TGSongReader reader, Path path) throws Exception {
        try (InputStream input = Files.newInputStream(path)) {
            TGSongReaderHandle handle = new TGSongReaderHandle();
            handle.setFactory(new TGFactory());
            handle.setInputStream(input);
            reader.read(handle);
            return handle.getSong();
        }
    }

    private static void write(TGSongWriter writer, TGSong song, String extension) throws Exception {
        try (OutputStream output = Files.newOutputStream(DIR.resolve(STUDY + extension))) {
            TGSongWriterHandle handle = new TGSongWriterHandle();
            handle.setFactory(new TGFactory());
            handle.setSong(song);
            handle.setOutputStream(output);
            writer.write(handle);
        }
    }

    // GP6's uncompressed BCFS container uses 4 KiB sectors after the magic.
    // Sector zero is reserved, sector one is the file entry, and the GPIF follows.
    private static void writeGpx(Path target, byte[] gpif) throws IOException {
        int sectorSize = 4096;
        int entry = 4 + sectorSize;
        int sectors = (gpif.length + sectorSize - 1) / sectorSize;
        if (148 + (sectors + 1) * Integer.BYTES > sectorSize) {
            throw new IOException("The GPIF does not fit this single-entry fixture container");
        }
        ByteBuffer data = ByteBuffer.allocate(4 + (2 + sectors) * sectorSize)
            .order(ByteOrder.LITTLE_ENDIAN);
        data.put("BCFS".getBytes(StandardCharsets.US_ASCII));
        data.position(entry);
        data.putInt(2);
        data.put("score.gpif".getBytes(StandardCharsets.US_ASCII));
        data.putInt(entry + 140, gpif.length);
        data.position(entry + 148);
        for (int i = 0; i < sectors; i++) {
            data.putInt(i + 2);
        }
        data.position(4 + 2 * sectorSize);
        data.put(gpif);
        Files.write(target, data.array());
    }

    private static void writeMxl(Path musicXml) throws IOException {
        try (ZipOutputStream zip = new ZipOutputStream(Files.newOutputStream(DIR.resolve(STUDY + ".mxl")))) {
            byte[] mediaType = "application/vnd.recordare.musicxml".getBytes(StandardCharsets.US_ASCII);
            CRC32 crc = new CRC32();
            crc.update(mediaType);
            ZipEntry mime = new ZipEntry("mimetype");
            mime.setMethod(ZipEntry.STORED);
            mime.setSize(mediaType.length);
            mime.setCrc(crc.getValue());
            zip.putNextEntry(mime);
            zip.write(mediaType);
            zip.closeEntry();

            zip.putNextEntry(new ZipEntry("META-INF/container.xml"));
            zip.write("""
                <?xml version="1.0" encoding="UTF-8"?>
                <container>
                  <rootfiles>
                    <rootfile full-path="ornament-study.musicxml" media-type="application/vnd.recordare.musicxml+xml"/>
                  </rootfiles>
                </container>
                """.getBytes(StandardCharsets.UTF_8));
            zip.closeEntry();
            zip.putNextEntry(new ZipEntry(musicXml.getFileName().toString()));
            Files.copy(musicXml, zip);
            zip.closeEntry();
        }
    }
}
