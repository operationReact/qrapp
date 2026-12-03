package com.broandbro.qrapp.service;

import com.broandbro.qrapp.entity.Location;
import com.broandbro.qrapp.repository.LocationRepository;
import org.junit.jupiter.api.Test;
import org.junit.jupiter.api.extension.ExtendWith;
import org.mockito.Mock;
import org.mockito.junit.jupiter.MockitoExtension;

import static org.assertj.core.api.Assertions.assertThat;
import static org.mockito.Mockito.when;

@ExtendWith(MockitoExtension.class)
class LocationCodeServiceTest {
    @Mock
    LocationRepository locationRepository;

    @Test
    void usesOneGlobalSequenceAcrossPrefixesAndStates() {
        when(locationRepository.nextGlobalCodeSequence()).thenReturn(1L, 2L, 3L);

        Location first = location("GeBBS Healthcare Solutions", "Telangana");
        Location second = location("Bro & Bro", "Telangana");
        Location third = location("ABC Foods", "Karnataka");

        new LocationCodeService(locationRepository).create(first);
        new LocationCodeService(locationRepository).create(second);
        new LocationCodeService(locationRepository).create(third);

        assertThat(first.getCode()).isEqualTo("GEBBS-TG-001");
        assertThat(second.getCode()).isEqualTo("BROBRO-TG-002");
        assertThat(third.getCode()).isEqualTo("ABC-KA-003");
    }

    @Test
    void formatsSequencesAboveNinetyNineWithoutTruncation() {
        when(locationRepository.nextGlobalCodeSequence()).thenReturn(100L);
        Location location = location("Urban", "Maharashtra");

        new LocationCodeService(locationRepository).create(location);

        assertThat(location.getCode()).isEqualTo("URBAN-MH-100");
    }

    @Test
    void preservesAutomaticCodeWhenLocationChangesState() {
        Location location = location("GeBBS Healthcare Solutions", "Karnataka");
        location.setId(7L);
        location.setCode("GEBBS-TG-001");
        location.setCodeSequence(1L);
        location.setCodeManuallyEdited(false);

        new LocationCodeService(locationRepository).update(location, "GEBBS-KA-001");

        assertThat(location.getCode()).isEqualTo("GEBBS-TG-001");
        assertThat(location.getCodeSequence()).isEqualTo(1L);
        assertThat(location.getCodeManuallyEdited()).isFalse();
    }

    @Test
    void preservesManualCodeWhenNameOrStateChanges() {
        Location location = location("GeBBS Healthcare Solutions", "Karnataka");
        location.setId(7L);
        location.setCode("GEBBS-HYD-001");
        location.setCodeSequence(1L);
        location.setCodeManuallyEdited(true);

        new LocationCodeService(locationRepository).update(location, "GEBBS-HYD-001");

        assertThat(location.getCode()).isEqualTo("GEBBS-HYD-001");
        assertThat(location.getCodeManuallyEdited()).isTrue();
    }

    @Test
    void ignoresClientCodeAndRetriesAnExistingGeneratedCode() {
        Location location = location("ABC Foods", "Karnataka");
        when(locationRepository.nextGlobalCodeSequence()).thenReturn(1L, 2L);
        when(locationRepository.existsByCode("ABC-KA-001")).thenReturn(true);
        new LocationCodeService(locationRepository).create(location, "CLIENT-KA-999");
        assertThat(location.getCode()).isEqualTo("ABC-KA-002");
        assertThat(location.getCodeManuallyEdited()).isFalse();
    }

    @Test
    void preservesLegacyCodeWithoutAllocatingSequence() {
        Location location = location("Meenakshi Towers", "Telangana");
        location.setId(2L);
        location.setCode("MEENAKSHI_TOWERS");
        location.setCodeManuallyEdited(true);
        new LocationCodeService(locationRepository).update(location, "");
        assertThat(location.getCode()).isEqualTo("MEENAKSHI_TOWERS");
        assertThat(location.getCodeManuallyEdited()).isTrue();
        org.mockito.Mockito.verify(locationRepository, org.mockito.Mockito.never()).nextGlobalCodeSequence();
    }

    private Location location(String name, String state) {
        return Location.builder().name(name).stateUt(state).build();
    }
}
