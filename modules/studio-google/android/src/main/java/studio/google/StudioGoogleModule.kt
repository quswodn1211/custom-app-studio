package studio.google

import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.exceptions.GetCredentialCancellationException
import com.google.android.libraries.identity.googleid.GetSignInWithGoogleOption
import com.google.android.libraries.identity.googleid.GoogleIdTokenCredential
import expo.modules.kotlin.functions.Coroutine
import expo.modules.kotlin.modules.Module
import expo.modules.kotlin.modules.ModuleDefinition

class StudioGoogleModule : Module() {
  override fun definition() = ModuleDefinition {
    Name("StudioGoogle")
    AsyncFunction("signIn") Coroutine { audience: String ->
      val activity = requireNotNull(appContext.currentActivity)
      val option = GetSignInWithGoogleOption.Builder(audience).build()
      val request = GetCredentialRequest.Builder().addCredentialOption(option).build()
      try {
        val result = CredentialManager.create(activity).getCredential(activity, request)
        GoogleIdTokenCredential.createFrom(result.credential.data).idToken
      } catch (cancelled: GetCredentialCancellationException) {
        null
      }
    }
  }
}
