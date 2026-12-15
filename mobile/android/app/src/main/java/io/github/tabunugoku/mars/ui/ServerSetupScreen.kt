package io.github.tabunugoku.mars.ui

import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.systemBars
import androidx.compose.foundation.layout.windowInsetsPadding
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.verticalScroll
import androidx.compose.material3.Button
import androidx.compose.material3.Card
import androidx.compose.material3.CardDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import io.github.tabunugoku.mars.R
import io.github.tabunugoku.mars.data.HealthClient
import io.github.tabunugoku.mars.data.HealthResult
import io.github.tabunugoku.mars.data.ServerProfile
import io.github.tabunugoku.mars.data.ServerUrl
import io.github.tabunugoku.mars.data.StoredServers
import kotlinx.coroutines.launch

@Composable
fun ServerSetupScreen(
    state: StoredServers,
    canCancel: Boolean,
    onAddAndConnect: (name: String, normalizedUrl: String) -> Unit,
    onSelectProfile: (ServerProfile) -> Unit,
    onDeleteProfile: (ServerProfile) -> Unit,
    onToggleAutoFallback: (Boolean) -> Unit,
    onCancel: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    var nameInput by remember { mutableStateOf("") }
    var urlInput by remember { mutableStateOf(state.active?.url ?: "") }
    var checking by remember { mutableStateOf(false) }
    var errorText by remember { mutableStateOf<String?>(null) }

    val invalidUrlMsg = stringResource(R.string.error_invalid_url)
    val notMarsMsg = stringResource(R.string.error_not_mars)
    val unreachableFmt = stringResource(R.string.error_unreachable, "%1\$s")

    fun submit() {
        if (checking) return
        val normalized = ServerUrl.normalize(urlInput)
        if (normalized == null) {
            errorText = invalidUrlMsg
            return
        }
        errorText = null
        checking = true
        scope.launch {
            when (val res = HealthClient.check(normalized)) {
                is HealthResult.Ok -> {
                    checking = false
                    onAddAndConnect(nameInput.trim(), normalized)
                }
                HealthResult.NotMars -> {
                    checking = false
                    errorText = notMarsMsg
                }
                is HealthResult.Unreachable -> {
                    checking = false
                    errorText = unreachableFmt.replace("%1\$s", res.reason)
                }
            }
        }
    }

    Surface(
        modifier = Modifier.fillMaxSize(),
        color = MaterialTheme.colorScheme.background,
    ) {
        Column(
            modifier = Modifier
                .fillMaxSize()
                .windowInsetsPadding(WindowInsets.systemBars)
                .imePadding()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 24.dp, vertical = 24.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Text(
                text = stringResource(R.string.setup_title),
                style = MaterialTheme.typography.headlineMedium,
                color = MaterialTheme.colorScheme.onBackground,
            )
            Text(
                text = stringResource(R.string.setup_subtitle),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )

            OutlinedTextField(
                value = urlInput,
                onValueChange = {
                    urlInput = it
                    errorText = null
                },
                label = { Text(stringResource(R.string.field_url)) },
                placeholder = { Text(stringResource(R.string.field_url_placeholder)) },
                singleLine = true,
                enabled = !checking,
                keyboardOptions = KeyboardOptions(
                    keyboardType = KeyboardType.Uri,
                    imeAction = ImeAction.Next,
                ),
                modifier = Modifier.fillMaxWidth(),
            )

            OutlinedTextField(
                value = nameInput,
                onValueChange = { nameInput = it },
                label = { Text(stringResource(R.string.field_name)) },
                placeholder = { Text(stringResource(R.string.field_name_placeholder)) },
                singleLine = true,
                enabled = !checking,
                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Done),
                keyboardActions = KeyboardActions(onDone = { submit() }),
                modifier = Modifier.fillMaxWidth(),
            )

            if (errorText != null) {
                Text(
                    text = errorText!!,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.error,
                )
            }

            Row(
                modifier = Modifier.fillMaxWidth(),
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Button(
                    onClick = { submit() },
                    enabled = !checking && urlInput.isNotBlank(),
                    modifier = Modifier.weight(1f),
                ) {
                    if (checking) {
                        CircularProgressIndicator(
                            modifier = Modifier.size(18.dp),
                            strokeWidth = 2.dp,
                            color = MaterialTheme.colorScheme.onPrimary,
                        )
                        Spacer(modifier = Modifier.size(8.dp))
                        Text(stringResource(R.string.btn_testing))
                    } else {
                        Text(stringResource(R.string.btn_test_connect))
                    }
                }
                if (canCancel) {
                    OutlinedButton(
                        onClick = onCancel,
                        enabled = !checking,
                    ) {
                        Text(stringResource(R.string.btn_cancel))
                    }
                }
            }

            if (state.profiles.isNotEmpty()) {
                Spacer(modifier = Modifier.height(8.dp))
                HorizontalDivider()
                Text(
                    text = stringResource(R.string.saved_servers),
                    style = MaterialTheme.typography.titleMedium,
                )

                for (profile in state.profiles) {
                    val isActive = profile.id == state.active?.id
                    Card(
                        modifier = Modifier.fillMaxWidth(),
                        colors = CardDefaults.cardColors(
                            containerColor = MaterialTheme.colorScheme.surface,
                        ),
                    ) {
                        Column(
                            modifier = Modifier
                                .fillMaxWidth()
                                .padding(14.dp),
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(
                                    text = profile.name.ifBlank { profile.url },
                                    style = MaterialTheme.typography.titleSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                    modifier = Modifier.weight(1f),
                                )
                                if (isActive) {
                                    Text(
                                        text = stringResource(R.string.active_badge),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary,
                                    )
                                }
                            }
                            if (profile.name.isNotBlank()) {
                                Text(
                                    text = profile.url,
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            Row(
                                modifier = Modifier.fillMaxWidth(),
                                horizontalArrangement = Arrangement.End,
                            ) {
                                TextButton(onClick = { onDeleteProfile(profile) }) {
                                    Text(
                                        text = stringResource(R.string.btn_delete),
                                        color = MaterialTheme.colorScheme.error,
                                    )
                                }
                                TextButton(onClick = { onSelectProfile(profile) }) {
                                    Text(stringResource(R.string.btn_connect))
                                }
                            }
                        }
                    }
                }

                if (state.profiles.size >= 2) {
                    Row(
                        modifier = Modifier
                            .fillMaxWidth()
                            .padding(vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Text(
                            text = stringResource(R.string.auto_fallback_label),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.weight(1f),
                        )
                        Switch(
                            checked = state.autoFallback,
                            onCheckedChange = onToggleAutoFallback,
                        )
                    }
                }
            }

            Spacer(modifier = Modifier.height(8.dp))
            Text(
                text = stringResource(R.string.hint_three_finger),
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
